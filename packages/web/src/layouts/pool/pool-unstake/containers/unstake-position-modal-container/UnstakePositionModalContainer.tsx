import { useCallback } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import type { BroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { DexEvent } from "@repositories/common";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useGetPoolList, useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { UnstakePositionsRequest } from "@repositories/position/request";
import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";

interface UnstakePositionModalContainerProps {
  broadcast: BroadcastHandler;
  positions: PoolPositionModel[];
  refetchPositions: () => Promise<void>;
}

const UnstakePositionModalContainer = ({
  broadcast,
  positions,
  refetchPositions,
}: UnstakePositionModalContainerProps) => {
  const { account, walletClient, currentChainId } = useWallet();
  const { positionRepository } = useGnoswapContext();
  const { invalidateQueryKey } = useInvalidateQueries();

  const router = useRouter();
  const clearModal = useClearModal();
  const { broadcastRejected, broadcastSuccess, broadcastError, broadcastLoading, openModal } = broadcast;
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { refetch: refetchPools } = useGetPoolList();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(positions?.[0]?.poolPath);

  const { pooledTokenInfos } = usePositionsRewards({ positions });

  const { getMessage } = useMessage();

  const closeAfterSuccess = useCallback(() => {
    clearModal();
    router.push(router.asPath.replace("/unstake", ""));
  }, [clearModal, router]);

  const unstakeOnSubmit = useCallback(async (): Promise<void> => {
    const address = account?.address;
    if (!address) {
      return;
    }

    type Outcome = "success" | "rejected" | "error";
    let outcome: Outcome;
    let messageData: Parameters<typeof getMessage>[2] = {};
    let txHash: string | undefined;

    try {
      const walletType = walletClient?.getWalletType();

      const request: UnstakePositionsRequest = {
        positions,
        caller: address,
      };

      const tokenA = pooledTokenInfos?.[0];
      const tokenB = pooledTokenInfos?.[1];
      if (!tokenA?.token || !tokenB?.token) {
        throw new Error("Missing pooled token information");
      }

      messageData = {
        tokenASymbol: tokenA.token.symbol,
        tokenBSymbol: tokenB.token.symbol,
        tokenAAmount: tokenA.amount,
        tokenBAmount: tokenB.amount,
      };

      if (walletType === "ADENA") {
        broadcastLoading(getMessage(DexEvent.UNSTAKE, "pending", messageData));
      }

      const result = await positionRepository.unstakePositions(request);

      txHash = result?.data?.hash;
      const enqueueTransaction = () => {
        enqueueEvent({
          txHash,
          action: DexEvent.UNSTAKE,
          visibleEmitResult: true,
          checkWugnotTransfer: true,
          formatData: () => messageData,
          onEmit: async () => {
            refetchPools();
            refetchPositions();
            refetchPoolDetails();
            invalidateQueryKey("UnstakePosition", [
              [QUERY_KEY.positions, currentChainId, address],
              [QUERY_KEY.positionSummary, currentChainId, address],
              [QUERY_KEY.poolStakingSummary],
            ]);
          },
          onUpdate: async () => {
            updateBalances();
          },
        });
      };

      switch (result?.code) {
        case 0:
          enqueueTransaction();
          outcome = "success";
          break;
        case ERROR_VALUE.TRANSACTION_FAILED.status:
          enqueueTransaction(); // Track the on-chain failure.
          outcome = "error";
          break;
        case ERROR_VALUE.TRANSACTION_REJECTED.status:
          outcome = "rejected";
          break;
        default:
          outcome = "error";
      }
    } catch (err) {
      console.error("UnStakePositions Error: ", err);
      outcome = "error";
    }

    switch (outcome) {
      case "success":
        setTimeout(() => {
          if (txHash) {
            broadcastSuccess(getMessage(DexEvent.UNSTAKE, "success", messageData, txHash), closeAfterSuccess);
          } else {
            broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, closeAfterSuccess);
          }
          openModal();
        }, 1000);
        break;
      case "rejected":
        broadcastRejected(getMessage(DexEvent.UNSTAKE, "error", messageData), clearModal);
        openModal();
        break;
      case "error":
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
        openModal();
        break;
    }
  }, [
    account?.address,
    pooledTokenInfos,
    walletClient,
    positions,
    positionRepository,
    broadcastLoading,
    broadcastSuccess,
    broadcastRejected,
    broadcastError,
    getMessage,
    enqueueEvent,
    refetchPools,
    refetchPositions,
    refetchPoolDetails,
    updateBalances,
    openModal,
    closeAfterSuccess,
    clearModal,
    invalidateQueryKey,
    currentChainId,
  ]);

  return <UnstakePositionModal positions={positions} close={clearModal} onSubmit={unstakeOnSubmit} />;
};

export default UnstakePositionModalContainer;
