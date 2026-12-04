import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useCallback } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import type { BroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { DexEvent } from "@repositories/common";
import { RemoveLiquidityRequest } from "@repositories/position/request";
import { checkGnotPath } from "@utils/common";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { markPositionRemovalsIndexed, recordConfirmedPositionRemovals } from "@utils/position-removal-cache";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import RemovePositionModal from "../../components/remove-position-modal/RemovePositionModal";

interface RemovePositionModalContainerProps {
  broadcast: BroadcastHandler;
  selectedPositions: PoolPositionModel[];
  allPosition: PoolPositionModel[];
  positionLiquidities: Record<string, BigNumber>;
  refetchPositions: () => Promise<void>;
}

const RemovePositionModalContainer = ({
  broadcast,
  selectedPositions,
  allPosition,
  positionLiquidities,
}: RemovePositionModalContainerProps) => {
  const { account, walletClient, currentChainId } = useWallet();
  const { positionRepository } = useGnoswapContext();
  const queryClient = useQueryClient();

  const router = useRouter();
  const clearModal = useClearModal();
  const {
    broadcastRejected,
    broadcastSuccess,
    broadcastLoading,
    broadcastError,
    openModal: openTransactionConfirmModal,
  } = broadcast;
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { pooledTokenInfos } = usePositionsRewards({
    positions: selectedPositions,
  });

  const onCloseConfirmTransactionModal = useCallback(() => {
    clearModal();
    router.push(router.asPath.replace("/remove", ""));
  }, [clearModal, router]);

  const { getMessage } = useMessage();

  const tokenTransform = useCallback((token: TokenModel) => {
    if (token.path === GNOT_TOKEN.path) {
      return WUGNOT_TOKEN;
    }

    return token;
  }, []);

  const removeOnSubmit = useCallback(async (): Promise<void> => {
    const address = account?.address;
    if (!address) {
      return;
    }

    type Outcome = "success" | "rejected" | "error";
    let outcome: Outcome;
    let messageData: Parameters<typeof getMessage>[2] = {};
    let txHash: string | undefined;

    try {
      const lpTokenIds = selectedPositions.map(position => position.lpTokenId);
      const approveTokenPaths = [
        ...new Set(
          selectedPositions.flatMap(position => [
            position.pool.tokenA.wrappedPath || checkGnotPath(position.pool.tokenA.path),
            position.pool.tokenB.wrappedPath || checkGnotPath(position.pool.tokenB.path),
          ]),
        ),
      ];

      const walletType = walletClient?.getWalletType();

      const request: RemoveLiquidityRequest = {
        lpTokenIds,
        positionLiquidities,
        tokenPaths: approveTokenPaths,
        caller: address,
      };

      const tokenA = pooledTokenInfos?.[0];
      const tokenB = pooledTokenInfos?.[1];
      if (!tokenA?.token || !tokenB?.token) {
        throw new Error("Missing pooled token information");
      }

      messageData = {
        tokenASymbol: tokenTransform(tokenA.token).symbol,
        tokenBSymbol: tokenTransform(tokenB.token).symbol,
        tokenAAmount: tokenA.amount,
        tokenBAmount: tokenB.amount,
      };

      if (walletType === "ADENA") {
        broadcastLoading(getMessage(DexEvent.REMOVE, "pending", messageData));
      }

      const result = await positionRepository.removeLiquidity(request);

      txHash = result?.data?.hash;
      const enqueueTransaction = () => {
        const refresh = createPoolMutationRefresh(queryClient, {
          poolPaths: selectedPositions.map(position => position.poolPath),
          chainId: currentChainId,
          address,
          updateBalances,
        });
        const fullyRemovedPositions = selectedPositions.filter(
          position =>
            position.liquidity > 0n && positionLiquidities[position.lpTokenId]?.eq(position.liquidity.toString()),
        );
        enqueueEvent({
          txHash,
          action: DexEvent.REMOVE,
          visibleEmitResult: true,
          checkWugnotTransfer: true,
          formatData: () => messageData,
          onUpdate: async status => {
            if (status === "SUCCESS" && txHash) {
              recordConfirmedPositionRemovals(queryClient, currentChainId, address, txHash, fullyRemovedPositions);
            }
            await refresh.onUpdate(status);
          },
          onEmit: async status => {
            try {
              await refresh.onEmit(status);
            } finally {
              if (status === "SUCCESS" && txHash) {
                markPositionRemovalsIndexed(queryClient, currentChainId, address, txHash);
              }
            }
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
      console.error("RemoveLiquidity Error: ", err);
      outcome = "error";
    }

    switch (outcome) {
      case "success":
        setTimeout(() => {
          if (txHash) {
            broadcastSuccess(
              getMessage(DexEvent.REMOVE, "success", messageData, txHash),
              onCloseConfirmTransactionModal,
            );
          } else {
            broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onCloseConfirmTransactionModal);
          }
          openTransactionConfirmModal();
        }, 1000);
        break;
      case "rejected":
        broadcastRejected(getMessage(DexEvent.REMOVE, "error", messageData), clearModal);
        openTransactionConfirmModal();
        break;
      case "error":
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
        openTransactionConfirmModal();
        break;
    }
  }, [
    account?.address,
    walletClient,
    selectedPositions,
    positionLiquidities,
    tokenTransform,
    pooledTokenInfos,
    broadcastLoading,
    broadcastSuccess,
    broadcastRejected,
    broadcastError,
    getMessage,
    enqueueEvent,
    queryClient,
    currentChainId,
    updateBalances,
    openTransactionConfirmModal,
    onCloseConfirmTransactionModal,
    clearModal,
    positionRepository,
  ]);

  return (
    <RemovePositionModal
      selectedPositions={selectedPositions}
      allPositions={allPosition}
      close={clearModal}
      onSubmit={removeOnSubmit}
    />
  );
};

export default RemovePositionModalContainer;
