import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";

import type { BroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { DexEvent } from "@repositories/common";
import { RemoveLiquidityRequest } from "@repositories/position/request";
import { checkGnotPath, toReceivedToken } from "@utils/common";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { markPositionRemovalsIndexed, recordConfirmedPositionRemovals } from "@utils/position-removal-cache";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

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
  const { account, currentChainId } = useWallet();
  const { positionRepository } = useGnoswapContext();
  const queryClient = useQueryClient();

  const router = useRouter();
  const clearModal = useClearModal();
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { pooledTokenInfos } = usePositionsRewards({
    positions: selectedPositions,
  });

  const closeAfterSuccess = () => {
    clearModal();
    router.push(router.asPath.replace("/remove", ""));
  };
  const beginFeedback = useTxOutcomeFeedback(broadcast, {
    event: DexEvent.REMOVE,
    onSuccessClose: closeAfterSuccess,
  });

  const removeOnSubmit = async (): Promise<void> => {
    const address = account?.address;
    if (!address) {
      return;
    }

    const { show, showPending } = beginFeedback();
    const messageData = toPoolPairMessageData(pooledTokenInfos, toReceivedToken);
    if (!messageData) {
      show({ kind: "error" });
      return;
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

    const request: RemoveLiquidityRequest = {
      lpTokenIds,
      positionLiquidities,
      tokenPaths: approveTokenPaths,
      caller: address,
    };

    showPending(messageData);

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.removeLiquidity(request));
      if (outcome.kind === "success" || outcome.kind === "failed") {
        const { txHash } = outcome;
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
      }
    } catch (err) {
      console.error("RemoveLiquidity Error: ", err);
      outcome = { kind: "error" };
    }

    show(outcome, messageData);
  };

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
