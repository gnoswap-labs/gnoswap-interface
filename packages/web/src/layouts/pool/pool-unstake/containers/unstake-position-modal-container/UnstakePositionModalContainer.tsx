import { useCallback } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import type { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { DexEvent } from "@repositories/common";
import { formatPoolPairAmount } from "@utils/new-number-utils";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useGetPoolList, useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { UnstakePositionsRequest } from "@repositories/position/request";
import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";

interface UnstakePositionModalContainerProps {
  broadcast: Pick<
    ReturnType<typeof useBroadcastHandler>,
    "broadcastLoading" | "broadcastSuccess" | "broadcastRejected" | "broadcastError" | "openModal"
  >;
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

  const buildWalletAction = async (request: UnstakePositionsRequest) => {
    return await positionRepository.unstakePositions(request).catch(() => null);
  };

  const unstakeOnSubmit = useCallback(async () => {
    const address = account?.address;
    if (!address) {
      return null;
    }

    const tokenA = pooledTokenInfos?.[0];
    const tokenB = pooledTokenInfos?.[1];

    const messageData = {
      tokenASymbol: tokenA?.token?.symbol,
      tokenBSymbol: tokenB?.token?.symbol,
      tokenAAmount: formatPoolPairAmount(tokenA?.amount, { decimals: tokenA?.token?.decimals, isKMB: false }),
      tokenBAmount: formatPoolPairAmount(tokenB?.amount, { decimals: tokenB?.token?.decimals, isKMB: false }),
    };

    const walletType = walletClient?.getWalletType();

    const request: UnstakePositionsRequest = {
      positions,
      caller: address,
    };

    if (walletType === "ADENA") {
      broadcastLoading(getMessage(DexEvent.UNSTAKE, "pending", messageData));
    }

    try {
      const result = await buildWalletAction(request);

      if (result) {
        if (result.code === 0 || result.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
          enqueueEvent({
            txHash: result.data?.hash,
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
        }
        if (result.code === 0) {
          setTimeout(() => {
            if (result.data?.hash) {
              broadcastSuccess(
                getMessage(DexEvent.UNSTAKE, "success", messageData, result.data.hash),
                closeAfterSuccess,
              );
            } else {
              broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, closeAfterSuccess);
            }
            openModal();
          }, 1000);
        } else if (result.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
          broadcastRejected(getMessage(DexEvent.UNSTAKE, "error", messageData), clearModal);
          openModal();
        } else {
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
          openModal();
        }
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
        openModal();
      }
      return result;
    } catch (err) {
      console.log("UnStakePositions Error: ", err);
      broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
      openModal();
    }
  }, [
    account?.address,
    pooledTokenInfos,
    walletClient,
    positions,
    buildWalletAction,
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
