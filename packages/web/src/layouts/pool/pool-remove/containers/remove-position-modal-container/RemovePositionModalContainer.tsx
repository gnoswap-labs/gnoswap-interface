import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useCallback } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import type { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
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
import { formatPoolPairAmount } from "@utils/new-number-utils";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { markPositionRemovalsIndexed, recordConfirmedPositionRemovals } from "@utils/position-removal-cache";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import RemovePositionModal from "../../components/remove-position-modal/RemovePositionModal";

interface RemovePositionModalContainerProps {
  broadcast: Pick<
    ReturnType<typeof useBroadcastHandler>,
    "broadcastLoading" | "broadcastSuccess" | "broadcastRejected" | "broadcastError" | "openModal"
  >;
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

  const buildWalletAction = async (request: RemoveLiquidityRequest) => {
    return await positionRepository.removeLiquidity(request).catch(() => null);
  };

  const removeOnSubmit = useCallback(async () => {
    const address = account?.address;
    if (!address) {
      return null;
    }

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

    const broadcastMessageData = {
      tokenASymbol: tokenTransform(pooledTokenInfos?.[0].token).symbol,
      tokenBSymbol: tokenTransform(pooledTokenInfos?.[1]?.token).symbol,
      tokenAAmount: formatPoolPairAmount(pooledTokenInfos?.[0]?.amount, {
        decimals: pooledTokenInfos?.[0].token.decimals,
        isKMB: false,
      }),

      tokenBAmount: formatPoolPairAmount(pooledTokenInfos?.[1]?.amount, {
        decimals: pooledTokenInfos?.[1].token.decimals,
        isKMB: false,
      }),
    };

    if (walletType === "ADENA") {
      broadcastLoading(getMessage(DexEvent.REMOVE, "pending", broadcastMessageData));
    }

    try {
      const result = await buildWalletAction(request);

      if (result) {
        if (result.code === 0 || result.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
          const txHash = result.data?.hash;
          const refresh = createPoolMutationRefresh(queryClient, {
            poolPaths: selectedPositions.map(position => position.poolPath),
            chainId: currentChainId,
            address,
            updateBalances,
          });
          const fullyRemovedPositions = selectedPositions.filter(position =>
            position.liquidity > 0n && positionLiquidities[position.lpTokenId]?.eq(position.liquidity.toString()),
          );
          enqueueEvent({
            txHash,
            action: DexEvent.REMOVE,
            visibleEmitResult: true,
            checkWugnotTransfer: true,
            formatData: response => {
              if (!response) {
                return broadcastMessageData;
              }
              return broadcastMessageData;
            },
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
        }
        if (result.code === 0) {
          setTimeout(async () => {
            if (result.data?.hash) {
              broadcastSuccess(
                getMessage(DexEvent.REMOVE, "success", { ...broadcastMessageData }, result.data.hash),
                onCloseConfirmTransactionModal,
              );
            } else {
              broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onCloseConfirmTransactionModal);
            }
            openTransactionConfirmModal();
          }, 1000);
        } else if (result.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
          broadcastRejected(
            getMessage(DexEvent.REMOVE, "error", { ...broadcastMessageData }),
            onCloseConfirmTransactionModal,
          );
          openTransactionConfirmModal();
        } else {
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onCloseConfirmTransactionModal);
          openTransactionConfirmModal();
        }
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onCloseConfirmTransactionModal);
        openTransactionConfirmModal();
      }
      return result;
    } catch (err) {
      console.log("RemoveLiquidity Error: ", err);
      broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onCloseConfirmTransactionModal);
      openTransactionConfirmModal();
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
    buildWalletAction,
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
