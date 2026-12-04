import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useAtom, useStore } from "jotai";
import { useCallback, useMemo, useRef } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { RANGE_STATUS_OPTION, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { useAddress } from "@hooks/common/use-address";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { DexEvent } from "@repositories/common";
import { getWalletBalanceQuerySnapshot, isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { CommonState } from "@states/index";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { QUERY_KEY } from "@query/query-keys";
import { IncreaseLiquidityRequest } from "@repositories/position/request";
import { delay } from "@utils/common";
import { makeDisplayTokenAmount, withTokenRouteMetadata } from "@utils/token-utils";
import { getReadyPoolState, isSamePoolState, ReadyPoolState, refreshReadyPoolState } from "@utils/pool-state-utils";
import IncreasePositionModalContainer from "../../../layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer";

export interface Props {
  openModal: () => void;
}

export interface IncreasePositionModal {
  selectedPosition: PoolPositionModel | null;
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  tokenAAmountInput: TokenAmountInputModel;
  tokenBAmountInput: TokenAmountInputModel;
  quotedPoolState: ReadyPoolState | null;
  slippage: number;
  swapFeeTier: SwapFeeTierType | null;
  minPriceStr: string;
  maxPriceStr: string;
  rangeStatus: RANGE_STATUS_OPTION;
  isDepositTokenA: boolean;
  isDepositTokenB: boolean;
  refetchPositions: () => Promise<void>;
}

export const useIncreasePositionModal = ({
  selectedPosition,
  tokenA,
  tokenB,
  tokenAAmountInput,
  tokenBAmountInput,
  quotedPoolState,
  slippage,
  swapFeeTier,
  minPriceStr,
  maxPriceStr,
  rangeStatus,
  isDepositTokenA,
  isDepositTokenB,
}: IncreasePositionModal): Props => {
  const { account, walletClient, currentChainId, isSwitchNetwork } = useWallet();
  const queryClient = useQueryClient();
  const store = useStore();
  const { broadcastRejected, broadcastSuccess, broadcastLoading, broadcastError } = useBroadcastHandler();
  const { enqueueEvent } = useTransactionEventStore();
  const { invalidateQueryKey } = useInvalidateQueries();

  const router = useRouter();
  const { positionRepository } = useGnoswapContext();
  const { address } = useAddress();
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  const poolPath = selectedPosition?.poolPath || "";

  // Refetch functions
  const { tokens, isFetched: isFetchedTokens, updateBalances, displayBalanceStringMap } = useTokenData(true);
  const balanceQuerySnapshot = getWalletBalanceQuerySnapshot(
    queryClient,
    account,
    selectedPosition?.pool.tokenA.path,
    selectedPosition?.pool.tokenB.path,
  );
  const currentWallet = useRef({ account, isSwitchNetwork, displayBalanceStringMap, balanceQuerySnapshot });
  currentWallet.current = { account, isSwitchNetwork, displayBalanceStringMap, balanceQuerySnapshot };

  const handleRefreshData = useCallback(async () => {
    invalidateQueryKey("IncreasePosition", [
      [QUERY_KEY.pools],
      [QUERY_KEY.positions, currentChainId, address],
      [QUERY_KEY.positionSummary, currentChainId, address],
      [QUERY_KEY.poolDetail, poolPath],
      [QUERY_KEY.poolLiquidityTicks],
    ]);
  }, [invalidateQueryKey, poolPath, currentChainId, address]);

  const stayOnPageAfterNoticeRef = useRef(false);
  const confirmationInFlightRef = useRef(false);

  const onCloseConfirmTransactionModal = useCallback(() => {
    if (stayOnPageAfterNoticeRef.current) {
      stayOnPageAfterNoticeRef.current = false;
      return;
    }
    router.back();
  }, [router]);

  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal({
    closeCallback: onCloseConfirmTransactionModal,
  });

  const { getMessage } = useMessage();

  const amountInfo = useMemo(() => {
    if (!tokenA || !tokenB || !swapFeeTier) {
      return null;
    }
    return {
      tokenA: {
        info: tokenA,
        amount: tokenAAmountInput.amount,
        usdPrice: tokenAAmountInput.usdValue,
      },
      tokenB: {
        info: tokenB,
        amount: tokenBAmountInput.amount,
        usdPrice: tokenBAmountInput.usdValue,
      },
      feeRate: SwapFeeTierInfoMap[swapFeeTier].rateStr,
    };
  }, [swapFeeTier, tokenA, tokenAAmountInput, tokenBAmountInput, tokenB]);

  const buildWalletAction = async (request: IncreaseLiquidityRequest) => {
    return await positionRepository.increaseLiquidity(request).catch(() => null);
  };

  const increaseLiquidity = async (quotedPoolState: ReadyPoolState, isActive: () => boolean) => {
    if (!address || !selectedPosition || !isFetchedTokens) {
      return false;
    }
    const poolStateBeforeRefresh = getReadyPoolState(queryClient, poolPath);
    const poolStateAfterRefresh = await refreshReadyPoolState(queryClient, poolPath);
    if (!isActive()) return false;
    if (
      !isSamePoolState(quotedPoolState, poolStateBeforeRefresh) ||
      !isSamePoolState(quotedPoolState, poolStateAfterRefresh)
    ) {
      setOpenedModal(false);
      // Dismissing this notice keeps the user on the page to review the refreshed amounts.
      stayOnPageAfterNoticeRef.current = true;
      broadcastError(BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED);
      openTransactionConfirmModal();
      return false;
    }
    stayOnPageAfterNoticeRef.current = false;

    const tokenA = selectedPosition.pool.tokenA;
    const tokenB = selectedPosition.pool.tokenB;
    const latest = currentWallet.current;
    if (
      !account?.address ||
      latest.isSwitchNetwork ||
      latest.account?.address !== account.address ||
      latest.account?.chainId !== account.chainId ||
      !isCurrentWallet(store, account, walletClient)
    ) {
      return false;
    }
    const latestBalanceQuerySnapshot = getWalletBalanceQuerySnapshot(queryClient, account, tokenA.path, tokenB.path);
    if (latest.balanceQuerySnapshot.some((value, index) => value !== latestBalanceQuerySnapshot[index])) return false;
    const hasBalance = (token: TokenModel, amount: string) => {
      const required = BigNumber(amount);
      const submitted = BigNumber(Number(amount));
      if (!required.isFinite() || !submitted.isFinite() || required.isNegative()) return false;
      if (required.isZero()) return true;
      const balance = latest.displayBalanceStringMap[token.path] ?? latest.displayBalanceStringMap[token.priceID];
      return balance != null && required.isLessThanOrEqualTo(balance) && submitted.isLessThanOrEqualTo(balance);
    };
    if (!hasBalance(tokenA, tokenAAmountInput.amount) || !hasBalance(tokenB, tokenBAmountInput.amount)) return false;

    const walletType = walletClient?.getWalletType();

    if (walletType === "ADENA") {
      broadcastLoading(
        getMessage(DexEvent.ADD, "pending", {
          tokenASymbol: tokenA.symbol,
          tokenBSymbol: tokenB.symbol,
          tokenAAmount: Number(tokenAAmountInput.amount).toLocaleString("en-US", {
            maximumFractionDigits: tokenA.decimals,
          }),
          tokenBAmount: Number(tokenBAmountInput.amount).toLocaleString("en-US", {
            maximumFractionDigits: tokenB.decimals,
          }),
        }),
      );
    }

    const deadline = (Math.floor(Date.now() / 1000) + 60 * 5).toString();
    const request: IncreaseLiquidityRequest = {
      lpTokenId: selectedPosition.id.toString(),
      tokenA: withTokenRouteMetadata(tokenA, tokens),
      tokenB: withTokenRouteMetadata(tokenB, tokens),
      tokenAAmount: Number(tokenAAmountInput.amount),
      tokenBAmount: Number(tokenBAmountInput.amount),
      slippage: slippage,
      caller: address,
      deadline,
    };

    const result = await buildWalletAction(request);

    if (result) {
      if (result.code === 0 || result.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
        enqueueEvent({
          txHash: result.data?.hash,
          action: DexEvent.ADD,
          visibleEmitResult: true,
          formatData: response => {
            const tokenAAmount = response ? makeDisplayTokenAmount(tokenA, response[2]) : tokenAAmountInput.amount;
            const tokenBAmount = response ? makeDisplayTokenAmount(tokenB, response[3]) : tokenBAmountInput.amount;
            return {
              tokenASymbol: tokenA.symbol,
              tokenBSymbol: tokenB.symbol,
              tokenAAmount: Number(tokenAAmount).toLocaleString("en-US", {
                maximumFractionDigits: tokenA.decimals,
              }),
              tokenBAmount: Number(tokenBAmount).toLocaleString("en-US", {
                maximumFractionDigits: tokenB.decimals,
              }),
            };
          },
          onUpdate: async () => {
            updateBalances();
          },
          onEmit: async () => {
            await delay(1000);
            handleRefreshData();
          },
          onSuccess: handleRefreshData,
        });
      }

      if (result.code === 0) {
        openTransactionConfirmModal();
        const tokenAAmount = Number(tokenAAmountInput.amount).toLocaleString("en-US", {
          maximumFractionDigits: tokenA.decimals,
        });
        const tokenBAmount = Number(tokenBAmountInput.amount).toLocaleString("en-US", {
          maximumFractionDigits: tokenB.decimals,
        });

        broadcastSuccess(
          getMessage(
            DexEvent.ADD,
            "success",
            {
              tokenASymbol: tokenA.symbol,
              tokenBSymbol: tokenB.symbol,
              tokenAAmount,
              tokenBAmount,
            },
            result.data?.hash,
          ),
        );
      } else if (
        result.code === ERROR_VALUE.TRANSACTION_REJECTED.status // 4000
      ) {
        broadcastRejected(
          getMessage(DexEvent.ADD, "error", {
            tokenASymbol: tokenA.symbol,
            tokenBSymbol: tokenB.symbol,
            tokenAAmount: Number(tokenAAmountInput.amount).toLocaleString("en-US", {
              maximumFractionDigits: tokenA.decimals,
            }),
            tokenBAmount: Number(tokenBAmountInput.amount).toLocaleString("en-US", {
              maximumFractionDigits: tokenB.decimals,
            }),
          }),
        );
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      }
    }
    return true;
  };

  const confirmIncreaseLiquidity = (quotedPoolState: ReadyPoolState, isActive: () => boolean) => {
    if (confirmationInFlightRef.current || !isActive()) return Promise.resolve(false);
    confirmationInFlightRef.current = true;
    return increaseLiquidity(quotedPoolState, isActive).finally(() => {
      confirmationInFlightRef.current = false;
    });
  };

  const openModal = () => {
    if (
      !amountInfo ||
      !quotedPoolState ||
      !isSamePoolState(quotedPoolState, getReadyPoolState(queryClient, poolPath))
    ) {
      return;
    }
    const isActive = (): boolean => store.get(CommonState.openedModal) && store.get(CommonState.modalContent) === modal;
    const modal = (
      <IncreasePositionModalContainer
        amountInfo={amountInfo}
        minPriceStr={minPriceStr}
        maxPriceStr={maxPriceStr}
        rangeStatus={rangeStatus}
        isDepositTokenA={isDepositTokenA}
        isDepositTokenB={isDepositTokenB}
        confirm={() => confirmIncreaseLiquidity(quotedPoolState, isActive)}
      />
    );
    setOpenedModal(true);
    setModalContent(modal);
  };

  return {
    openModal,
  };
};
