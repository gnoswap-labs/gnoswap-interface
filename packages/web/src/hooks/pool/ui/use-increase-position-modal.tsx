import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useSetAtom, useStore } from "jotai";
import { useMemo, useRef } from "react";

import { RANGE_STATUS_OPTION, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { useAddress } from "@hooks/common/use-address";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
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
import { IncreaseLiquidityRequest } from "@repositories/position/request";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { makeDisplayTokenAmount, withTokenRouteMetadata } from "@utils/token-utils";
import { getReadyPoolState, isSamePoolState, ReadyPoolState, refreshReadyPoolState } from "@utils/pool-state-utils";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";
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

  const router = useRouter();
  const { positionRepository } = useGnoswapContext();
  const { address } = useAddress();
  const setOpenedModal = useSetAtom(CommonState.openedModal);
  const setModalContent = useSetAtom(CommonState.modalContent);

  const poolPath = selectedPosition?.poolPath ?? "";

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

  const confirmationInFlightRef = useRef(false);

  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal();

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

  const increaseLiquidity = async (quotedPoolState: ReadyPoolState, isActive: () => boolean): Promise<void> => {
    if (!address || !selectedPosition || !isFetchedTokens) {
      return;
    }
    const poolStateBeforeRefresh = getReadyPoolState(queryClient, poolPath, currentChainId);
    const poolStateAfterRefresh = await refreshReadyPoolState(queryClient, poolPath, currentChainId);
    if (!isActive()) return;
    if (
      !isSamePoolState(quotedPoolState, poolStateBeforeRefresh) ||
      !isSamePoolState(quotedPoolState, poolStateAfterRefresh)
    ) {
      setOpenedModal(false);
      broadcastError(BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED);
      openTransactionConfirmModal();
      return;
    }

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
      return;
    }
    const latestBalanceQuerySnapshot = getWalletBalanceQuerySnapshot(queryClient, account, tokenA.path, tokenB.path);
    if (latest.balanceQuerySnapshot.some((value, index) => value !== latestBalanceQuerySnapshot[index])) return;
    const hasBalance = (token: TokenModel, amount: string) => {
      const required = BigNumber(amount);
      const submitted = BigNumber(Number(amount));
      if (!required.isFinite() || !submitted.isFinite() || required.isNegative()) return false;
      if (required.isZero()) return true;
      const balance = latest.displayBalanceStringMap[token.path] ?? latest.displayBalanceStringMap[token.priceID];
      return balance != null && required.isLessThanOrEqualTo(balance) && submitted.isLessThanOrEqualTo(balance);
    };
    if (!hasBalance(tokenA, tokenAAmountInput.amount) || !hasBalance(tokenB, tokenBAmountInput.amount)) return;

    const formatAmount = (token: TokenModel, amount: string | number | null) =>
      Number(amount).toLocaleString("en-US", { maximumFractionDigits: token.decimals });
    const messageData = {
      tokenASymbol: tokenA.symbol,
      tokenBSymbol: tokenB.symbol,
      tokenAAmount: formatAmount(tokenA, tokenAAmountInput.amount),
      tokenBAmount: formatAmount(tokenB, tokenBAmountInput.amount),
    };

    if (walletClient?.getWalletType() === "ADENA") {
      broadcastLoading(getMessage(DexEvent.ADD, "pending", messageData));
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

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.increaseLiquidity(request));
    } catch (err) {
      console.error("IncreaseLiquidity Error: ", err);
      outcome = { kind: "error" };
    }

    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.ADD,
        visibleEmitResult: true,
        formatData: response =>
          response
            ? {
                ...messageData,
                tokenAAmount: formatAmount(tokenA, makeDisplayTokenAmount(tokenA, response[2])),
                tokenBAmount: formatAmount(tokenB, makeDisplayTokenAmount(tokenB, response[3])),
              }
            : messageData,
        ...createPoolMutationRefresh(queryClient, {
          poolPaths: [selectedPosition.poolPath],
          chainId: currentChainId,
          address,
          updateBalances,
        }),
      });
    }

    openTransactionConfirmModal();
    switch (outcome.kind) {
      case "success":
        broadcastSuccess(getMessage(DexEvent.ADD, "success", messageData, outcome.txHash), router.back);
        break;
      case "rejected":
        broadcastRejected(getMessage(DexEvent.ADD, "error", messageData), router.back);
        break;
      default:
        // On-chain failures and errors, including missing responses and repository exceptions.
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, router.back);
    }
  };

  const confirmIncreaseLiquidity = async (quotedPoolState: ReadyPoolState, isActive: () => boolean): Promise<void> => {
    if (confirmationInFlightRef.current || !isActive()) return;
    confirmationInFlightRef.current = true;
    return increaseLiquidity(quotedPoolState, isActive).finally(() => {
      confirmationInFlightRef.current = false;
    });
  };

  const openModal = () => {
    if (
      !amountInfo ||
      !quotedPoolState ||
      !isSamePoolState(quotedPoolState, getReadyPoolState(queryClient, poolPath, currentChainId))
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
