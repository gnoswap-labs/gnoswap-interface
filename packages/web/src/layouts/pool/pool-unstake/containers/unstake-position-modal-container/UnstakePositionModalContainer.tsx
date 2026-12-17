import { useEffect, useMemo, useRef } from "react";

import { useClearModal } from "@hooks/common/use-clear-modal";
import { type PrimitiveAtom, useAtomValue } from "jotai";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { UnstakePositionsRequest } from "@repositories/position/request";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";

interface UnstakePositionModalContainerProps {
  positions: PoolPositionModel[];
  refetchPositions: () => Promise<void>;
  openedAddress: string | undefined;
  openedChainId: string;
  openedPoolPath: string | null;
  openedPositionId: string | null;
  eligibilityAtom: PrimitiveAtom<boolean>;
  isSelectionEligible: (ids: number[]) => boolean;
}

const EMPTY_POSITIONS: PoolPositionModel[] = [];

const UnstakePositionModalContainer = ({
  positions,
  refetchPositions,
  openedAddress,
  openedChainId,
  openedPoolPath,
  openedPositionId,
  eligibilityAtom,
  isSelectionEligible,
}: UnstakePositionModalContainerProps) => {
  const selectionEligible = useAtomValue(eligibilityAtom);
  const { account, connected, currentChainId } = useWallet();
  const initialScope = useRef({ address: account?.address, chainId: currentChainId });
  const currentScope = useRef(initialScope.current);
  const mounted = useRef(true);
  const submitting = useRef(false);
  currentScope.current = { address: account?.address, chainId: currentChainId };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { positionRepository } = useGnoswapContext();
  const { invalidateQueryKey } = useInvalidateQueries();

  const router = useRouter();
  const clearModal = useClearModal();
  const scopeMatches = connected && !!openedAddress && account?.address === openedAddress &&
    currentChainId === openedChainId && router.getPoolPath() === openedPoolPath &&
    router.getPositionId() === openedPositionId;
  const selectedIds = useMemo(() => positions.map(position => position.id), [positions]);
  const visiblePositions = scopeMatches ? positions : EMPTY_POSITIONS;
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(positions?.[0]?.poolPath);

  const { pooledTokenInfos } = usePositionsRewards({ positions: visiblePositions });

  const closeAfterSuccess = () => {
    clearModal();
    router.push(router.asPath.replace("/unstake", ""));
  };
  const beginFeedback = useTxOutcomeFeedback({
    event: DexEvent.UNSTAKE,
    onSuccessClose: closeAfterSuccess,
    closeFormOnFailure: true,
  });

  const unstakeOnSubmit = async (): Promise<void> => {
    const { address } = currentScope.current;
    if (!mounted.current || !address || !scopeMatches || submitting.current) return;
    if (!isSelectionEligible(selectedIds)) {
      clearModal();
      return;
    }

    submitting.current = true;
    try {
      await submitUnstake(address);
    } finally {
      submitting.current = false;
    }
  };

  const submitUnstake = async (address: string): Promise<void> => {
    const { showResult, showPending } = beginFeedback();
    if (
      address !== initialScope.current.address ||
      currentScope.current.chainId !== initialScope.current.chainId ||
      !positions.length ||
      positions.some(position => position.owner.toLowerCase() !== address.toLowerCase())
    ) {
      showResult({ kind: "error" });
      return;
    }

    const messageData = toPoolPairMessageData(pooledTokenInfos);
    if (!messageData) {
      showResult({ kind: "error" });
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
    } catch (err) {
      console.error("UnStakePositions Error: ", err);
      outcome = { kind: "error" };
    }

    showResult(outcome, messageData);

    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.UNSTAKE,
        visibleEmitResult: true,
        checkWugnotTransfer: true,
        formatData: () => messageData,
        onEmit: async () => {
          refetchPositions();
          refetchPoolDetails();
          invalidateQueryKey("UnstakePosition", [
            [QUERY_KEY.pools],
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
  };

  return (
    <UnstakePositionModal
      positions={visiblePositions}
      close={clearModal}
      onSubmit={unstakeOnSubmit}
      disabled={!scopeMatches || !selectionEligible || !isSelectionEligible(selectedIds)}
    />
  );
};

export default UnstakePositionModalContainer;
