import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useAtom, useStore } from "jotai";
import { useCallback, useMemo } from "react";

import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";
import { toReceivedToken } from "@utils/common";
import { RANGE_STATUS_OPTION, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { TokenModel } from "@models/token/token-model";
import { DexEvent } from "@repositories/common";
import { CommonState } from "@states/index";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { makeDisplayTokenAmount } from "@utils/token-utils";

import { useTokenData } from "@hooks/token/data/use-token-data";
import { DecreaseLiquidityRequest } from "@repositories/position/request";
import { makePoolPath } from "@utils/pool-utils";
import DecreasePositionModalContainer from "../../../layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer";
import { IPooledTokenInfo } from "../data/use-decrease-handle";

export interface Props {
  openModal: () => void;
}

export interface DecreasePositionModal {
  positionId: string;
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  slippage: number;
  swapFeeTier: SwapFeeTierType | null;
  minPriceStr: string;
  maxPriceStr: string;
  rangeStatus: RANGE_STATUS_OPTION;
  calculatedLiquidity: string;
  pooledTokenInfos: IPooledTokenInfo | null;
  refetchPositions: () => Promise<void>;
}

export const useDecreasePositionModal = ({
  positionId,
  tokenA,
  slippage,
  tokenB,
  swapFeeTier,
  minPriceStr,
  maxPriceStr,
  rangeStatus,
  calculatedLiquidity,
  pooledTokenInfos,
}: DecreasePositionModal): Props => {
  const { account, walletClient, currentChainId, availNetwork } = useWallet();
  const store = useStore();
  const router = useRouter();
  const address = account?.address;
  const clearModal = useClearModal();

  const { positionRepository } = useGnoswapContext();
  const queryClient = useQueryClient();

  const onSuccessClose = useCallback(() => {
    clearModal();
    router.back();
  }, [clearModal, router]);

  const beginFeedback = useTxOutcomeFeedback({ event: DexEvent.REMOVE, onSuccessClose, onFailureClose: null });
  const { enqueueEvent } = useTransactionEventStore();

  const poolPath = makePoolPath(tokenA, tokenB, swapFeeTier);

  // Refetch functions
  const { updateBalances } = useTokenData(true);

  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  const amountInfo = useMemo(() => {
    if (!tokenA || !tokenB || !swapFeeTier) {
      return null;
    }
    return {
      tokenA,
      tokenB,
      feeRate: SwapFeeTierInfoMap[swapFeeTier].rateStr,
    };
  }, [swapFeeTier, tokenA, tokenB]);

  const decreaseLiquidity = useCallback(async () => {
    const { show, showPending } = beginFeedback();
    if (!address || !tokenA || !tokenB || !availNetwork || !isCurrentWallet(store, account, walletClient)) {
      return false;
    }

    const deadline = (Math.floor(Date.now() / 1000) + 60 * 5).toString();

    const poolAmountA = BigNumber(pooledTokenInfos?.poolAmountA ?? 0).toNumber();
    const poolAmountB = BigNumber(pooledTokenInfos?.poolAmountB ?? 0).toNumber();

    const receivedTokenA = toReceivedToken(tokenA);
    const receivedTokenB = toReceivedToken(tokenB);
    const defaultMessageData = {
      tokenASymbol: receivedTokenA.symbol,
      tokenBSymbol: receivedTokenB.symbol,
      tokenAAmount: Number(poolAmountA).toLocaleString("en-US", {
        maximumFractionDigits: tokenA.decimals,
      }),
      tokenBAmount: Number(poolAmountB).toLocaleString("en-US", {
        maximumFractionDigits: tokenB.decimals,
      }),
    };

    showPending({
      ...defaultMessageData,
      tokenAAmount: Number(pooledTokenInfos?.poolAmountA).toLocaleString("en-US", {
        maximumFractionDigits: receivedTokenA.decimals,
      }),
      tokenBAmount: Number(pooledTokenInfos?.poolAmountB).toLocaleString("en-US", {
        maximumFractionDigits: receivedTokenB.decimals,
      }),
    });

    const request: DecreaseLiquidityRequest = {
      lpTokenId: positionId,
      calculatedLiquidity,
      tokenA,
      tokenB,
      tokenAAmount: poolAmountA,
      tokenBAmount: poolAmountB,
      slippage,
      caller: address,
      deadline,
    };

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.decreaseLiquidity(request));
    } catch {
      outcome = { kind: "error" };
    }
    show(outcome, defaultMessageData);
    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.REMOVE,
        visibleEmitResult: true,
        checkWugnotTransfer: true,
        formatData: response => {
          if (!response) {
            return defaultMessageData;
          }
          return {
            ...defaultMessageData,
            tokenAAmount: Number(makeDisplayTokenAmount(receivedTokenA, response[4])).toLocaleString("en-US", {
              maximumFractionDigits: receivedTokenA.decimals,
            }),
            tokenBAmount: Number(makeDisplayTokenAmount(receivedTokenB, response[5])).toLocaleString("en-US", {
              maximumFractionDigits: receivedTokenB.decimals,
            }),
          };
        },
        ...createPoolMutationRefresh(queryClient, {
          poolPaths: [poolPath],
          chainId: currentChainId,
          address,
          updateBalances,
        }),
      });
    }
    return true;
  }, [
    account,
    availNetwork,
    store,
    address,
    tokenA,
    tokenB,
    pooledTokenInfos,
    walletClient,
    positionId,
    calculatedLiquidity,
    slippage,
    positionRepository,
    enqueueEvent,
    updateBalances,
    queryClient,
    currentChainId,
    poolPath,
    beginFeedback,
  ]);

  const openModal = useCallback(() => {
    if (!amountInfo) {
      return;
    }
    setOpenedModal(true);
    setModalContent(
      <DecreasePositionModalContainer
        amountInfo={amountInfo}
        minPriceStr={minPriceStr}
        maxPriceStr={maxPriceStr}
        rangeStatus={rangeStatus}
        calculateLiquidity={calculatedLiquidity}
        pooledTokenInfos={pooledTokenInfos}
        confirm={decreaseLiquidity}
      />,
    );
  }, [setModalContent, setOpenedModal, decreaseLiquidity, amountInfo, pooledTokenInfos]);

  return {
    openModal,
  };
};
