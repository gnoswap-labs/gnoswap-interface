import type { BroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetPoolList, useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { UnstakePositionsRequest } from "@repositories/position/request";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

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
  const { account, currentChainId } = useWallet();
  const { positionRepository } = useGnoswapContext();
  const { invalidateQueryKey } = useInvalidateQueries();

  const router = useRouter();
  const clearModal = useClearModal();
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { refetch: refetchPools } = useGetPoolList();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(positions?.[0]?.poolPath);

  const { pooledTokenInfos } = usePositionsRewards({ positions });

  const closeAfterSuccess = () => {
    clearModal();
    router.push(router.asPath.replace("/unstake", ""));
  };
  const beginFeedback = useTxOutcomeFeedback(broadcast, {
    event: DexEvent.UNSTAKE,
    onSuccessClose: closeAfterSuccess,
  });

  const unstakeOnSubmit = async (): Promise<void> => {
    const address = account?.address;
    if (!address) {
      return;
    }

    const { show, showPending } = beginFeedback();
    const messageData = toPoolPairMessageData(pooledTokenInfos);
    if (!messageData) {
      show({ kind: "error" });
      return;
    }

    const request: UnstakePositionsRequest = {
      positions,
      caller: address,
    };
    showPending(messageData);

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.unstakePositions(request));
      if (outcome.kind === "success" || outcome.kind === "failed") {
        enqueueEvent({
          txHash: outcome.txHash,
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
    } catch (err) {
      console.error("UnStakePositions Error: ", err);
      outcome = { kind: "error" };
    }

    show(outcome, messageData);
  };

  return <UnstakePositionModal positions={positions} close={clearModal} onSubmit={unstakeOnSubmit} />;
};

export default UnstakePositionModalContainer;
