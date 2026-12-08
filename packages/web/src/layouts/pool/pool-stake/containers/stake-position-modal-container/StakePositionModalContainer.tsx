import axios from "axios";
import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useAddress } from "@hooks/common/use-address";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useReferral } from "@hooks/common/use-referral";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetPoolList, useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { StakePositionsRequest } from "@repositories/position/request";
import { delay } from "@utils/common";
import { formatPoolPairAmount } from "@utils/new-number-utils";
import { confirmedPositionRemovalsKey, ConfirmedPositionRemoval } from "@utils/position-removal-cache";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

import StakePositionModal from "../../components/stake-position-modal/StakePositionModal";

interface StakePositionModalContainerProps {
  positions: PoolPositionModel[];
  refetchPositions: () => Promise<void>;
  onDeselect?: (ids: string[]) => void;
}

const StakePositionModalContainer = ({ positions, refetchPositions, onDeselect }: StakePositionModalContainerProps) => {
  const router = useCustomRouter();
  const { account, currentChainId } = useWallet();
  const queryClient = useQueryClient();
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
  const { address } = useAddress();
  const { enqueueEvent } = useTransactionEventStore();

  const poolPath = router.getPoolPath();

  // Refetch functions
  const { invalidateQueryKey } = useInvalidateQueries();
  const { refetch: refetchPools } = useGetPoolList();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(poolPath);

  const { positionRepository } = useGnoswapContext();

  const { getNextReferralAddress, removeReferrerFromLocalStorage } = useReferral();
  const clearModal = useClearModal();
  const { updateBalances } = useTokenData(true);

  const handleRefreshData = async () => {
    invalidateQueryKey("StakePosition", [
      [QUERY_KEY.pools],
      [QUERY_KEY.positions, currentChainId, address],
      [QUERY_KEY.positionSummary, currentChainId, address],
      [QUERY_KEY.poolDetail, poolPath],
      [QUERY_KEY.poolLiquidityTicks],
      [QUERY_KEY.poolStakingSummary],
    ]);
    await Promise.all([refetchPositions(), refetchPools(), refetchPoolDetails()]);
  };

  const onCloseConfirmTransactionModal = () => {
    clearModal();
    if (poolPath) {
      router.push(`/earn/pool?poolPath=${poolPath}`);
    }
  };

  const beginFeedback = useTxOutcomeFeedback({
    event: DexEvent.STAKE,
    onSuccessClose: onCloseConfirmTransactionModal,
  });

  const stakeOnSubmit = async (): Promise<void> => {
    const address = account?.address;
    if (!address || submitting.current) {
      return;
    }

    const { showResult, showPending } = beginFeedback();
    const scopeMatches = () =>
      mounted.current &&
      currentScope.current.address === initialScope.current.address &&
      currentScope.current.chainId === initialScope.current.chainId;
    const removedIds = () => {
      const removals = queryClient.getQueryData<ConfirmedPositionRemoval[]>(
        confirmedPositionRemovalsKey(currentChainId, address),
      ) ?? [];
      return positions.filter(position => removals.some(
        removal => removal.lpTokenId === position.lpTokenId && removal.poolPath === position.poolPath,
      )).map(position => position.lpTokenId);
    };
    if (!scopeMatches() || !positions.length ||
      positions.some(position => position.owner.toLowerCase() !== address.toLowerCase())) {
      showResult({ kind: "error" });
      return;
    }
    const rejectInvalid = (ids: string[]) => {
      onDeselect?.(ids);
      submitting.current = false;
      showResult({ kind: "error" });
    };
    const removed = removedIds();
    if (removed.length) {
      rejectInvalid(removed);
      return;
    }
    submitting.current = true;
    try {
      const latest = await Promise.allSettled(positions.map(position => positionRepository.getPositionById(position.lpTokenId)));
      if (!scopeMatches()) {
        submitting.current = false;
        return;
      }
      const invalid = new Set(removedIds());
      let unavailable = false;
      latest.forEach((result, index) => {
        const selected = positions[index];
        if (result.status === "rejected") {
          if (axios.isAxiosError(result.reason) && result.reason.response?.status === 404) invalid.add(selected.lpTokenId);
          else unavailable = true;
          return;
        }
        const position = result.value;
        if (!position || position.lpTokenId !== selected.lpTokenId || position.poolPath !== selected.poolPath ||
          position.owner.toLowerCase() !== address.toLowerCase() || position.closed || position.staked) {
          invalid.add(selected.lpTokenId);
        }
      });
      if (invalid.size) {
        rejectInvalid([...invalid]);
        return;
      }
      if (unavailable) {
        submitting.current = false;
        showResult({ kind: "error" });
        return;
      }
    } catch {
      submitting.current = false;
      if (scopeMatches()) showResult({ kind: "error" });
      return;
    }

    // Group balances by token path across the selected positions. With same-pool
    // selection this collapses to the pool's tokenA/tokenB exactly as before;
    // with a mixed-pool selection it keeps the (symbol, amount) pairs consistent
    // instead of mislabeling sums under positions[0]'s tokens.
    const grouped = new Map<string, { token: (typeof positions)[number]["pool"]["tokenA"]; amount: number }>();

    const add = (token: (typeof positions)[number]["pool"]["tokenA"], balance: string | number | null | undefined) => {
      if (!token?.path) return;
      const rawAmount = Number(balance ?? 0);
      const amount = Number.isFinite(rawAmount) ? rawAmount : 0;

      const existing = grouped.get(token.path);
      if (existing) {
        existing.amount += amount;
      } else {
        grouped.set(token.path, { token, amount });
      }
    };

    for (const position of positions) {
      add(position.pool.tokenA, position.tokenABalance);
      add(position.pool.tokenB, position.tokenBBalance);
    }

    const messageData = toPoolPairMessageData(
      Array.from(grouped.values()).map(({ token, amount }) => ({
        token,
        displayAmount: formatPoolPairAmount(amount, { decimals: token.decimals, isKMB: false }),
      })),
    );
    if (!messageData) {
      submitting.current = false;
      showResult({ kind: "error" });
      return;
    }

    const request: StakePositionsRequest = {
      lpTokenIds: positions.map(position => position.lpTokenId),
      caller: address,
      referrerAddress: getNextReferralAddress(),
    };
    showPending(messageData);

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.stakePositions(request));
    } catch (err) {
      console.error("StakePositions Error: ", err);
      outcome = { kind: "error" };
    }
    submitting.current = false;

    showResult(outcome, messageData);
    if (outcome.kind === "success") {
      onDeselect?.(positions.map(position => position.lpTokenId));
      removeReferrerFromLocalStorage();
    }

    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.STAKE,
        visibleEmitResult: true,
        formatData: () => messageData,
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
  };

  return <StakePositionModal positions={positions} close={clearModal} onSubmit={stakeOnSubmit} />;
};

export default StakePositionModalContainer;
