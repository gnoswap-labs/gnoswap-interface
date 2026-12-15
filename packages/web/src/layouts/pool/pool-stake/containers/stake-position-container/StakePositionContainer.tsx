import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { VideoGuideType } from "@constants/video-guide.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useStakePositionModal } from "@hooks/pool/ui/use-stake-position-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { PositionModel } from "@models/position/position-model";
import { useGetPositionById, useMakePoolPositions } from "@query/positions";
import { QUERY_KEY } from "@query/query-keys";
import { PositionConverter } from "@services/converters/position";
import { checkStakeSelection } from "../check-stake-selection";
import {
  confirmedPositionRemovalsKey,
  ConfirmedPositionRemoval,
  projectConfirmedPositionRemovals,
} from "@utils/position-removal-cache";

import StakePosition from "../../components/stake-position/StakePosition";

const POSITION_LIMIT = 20;

interface StakePositionContainerProps {
  onOpenVideoGuide: (type: VideoGuideType) => void;
}

const StakePositionContainer: React.FC<StakePositionContainerProps> = props => {
  const { connected, account, currentChainId } = useWallet();
  const poolPath = useCustomRouter().getPoolPath();
  const scope = JSON.stringify([currentChainId, connected ? account?.address : null, poolPath]);

  return <ScopedStakePositionContainer key={scope} {...props} />;
};

const ScopedStakePositionContainer: React.FC<StakePositionContainerProps> = ({ onOpenVideoGuide }) => {
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();
  const { connected, account, currentChainId, connectAccount } = useWallet();
  const address = connected ? account?.address : undefined;
  const { positionRepository } = useGnoswapContext();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [knownTotal, setKnownTotal] = useState(0);
  const [selectedPositions, setSelectedPositions] = useState<PoolPositionModel[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const [selectionError, setSelectionError] = useState<"select-all" | "validation" | null>(null);
  const [pendingAll, setPendingAll] = useState<{
    positions: PositionModel[];
    totalCount: number;
    retryMissing: boolean;
  } | null>(null);
  const selectingAllRef = useRef(false);
  const removalEvidence = useRef<{ removals: ConfirmedPositionRemoval[]; unsubscribe: () => void } | null>(null);
  const mounted = useRef(true);
  const entry = useRef<{ positionId: string | null; handled: boolean }>({ positionId: null, handled: false });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      removalEvidence.current?.unsubscribe();
      removalEvidence.current = null;
    };
  }, []);

  const {
    positions,
    totalPositionCount,
    isFetchedPosition,
    isError,
    loading,
    refetch: refetchPositions,
  } = usePositionData({
    address,
    poolPath: poolPath || undefined,
    page,
    limit: POSITION_LIMIT,
    withClosed: false,
    withAvailableStake: true,
    staked: false,
    queryOption: { enabled: !!address },
  });

  const pagePositions = useMemo(
    () => PositionConverter.convertPositions(positions).filter(position =>
      !position.staked && !position.closed && (!poolPath || position.poolPath === poolPath),
    ),
    [positions, poolPath],
  );
  const checkedList = useMemo(() => selectedPositions.map(position => position.lpTokenId), [selectedPositions]);
  const total = isFetchedPosition ? totalPositionCount : knownTotal;
  const totalPages = Math.max(1, Math.ceil(total / POSITION_LIMIT));

  useEffect(() => {
    if (!isFetchedPosition) return;
    setKnownTotal(totalPositionCount);
    setPage(current => Math.min(current, Math.max(1, Math.ceil(totalPositionCount / POSITION_LIMIT))));
  }, [isFetchedPosition, totalPositionCount]);

  // A selected row may be updated by a background refresh. Do not discard other
  // pages: absence from one offset window does not mean the position vanished.
  useEffect(() => {
    if (!isFetchedPosition) return;
    setSelectedPositions(previous => {
      let changed = false;
      const next = previous.map(selected => {
        const fresh = pagePositions.find(position => position.lpTokenId === selected.lpTokenId);
        if (!fresh || fresh === selected) return selected;
        changed = true;
        return fresh;
      });
      return changed ? next : previous;
    });
  }, [isFetchedPosition, pagePositions]);

  const linkedQuery = useGetPositionById(positionId || "", {
    queryKey: [QUERY_KEY.positionDetail, positionId || "", currentChainId],
    enabled: !!address && !!positionId && /^\d+$/.test(positionId),
    retry: false,
  });
  const linkedRawPositions = useMemo(() => linkedQuery.data ? [linkedQuery.data] : [], [linkedQuery.data]);
  const linkedPools = useMakePoolPositions(linkedRawPositions, !!linkedQuery.data && !linkedQuery.isFetching);
  const { data: linkedPositions } = linkedPools;
  const allPools = useMakePoolPositions(pendingAll?.positions, !!pendingAll, pendingAll?.retryMissing);

  useEffect(() => {
    if (!pendingAll) return;
    if (allPools.isFetched) {
      const removals = removalEvidence.current?.removals ?? [];
      const eligible = projectConfirmedPositionRemovals(
        { ...pendingAll, completePositions: pendingAll.positions },
        removals,
        false,
      ) ?? pendingAll;
      const eligibleIds = new Set(eligible.positions.map(position => position.lpTokenId));
      const available = allPools.data.filter(position => eligibleIds.has(position.lpTokenId));
      if (available.length === eligible.positions.length) {
        setSelectedPositions(PositionConverter.convertPositions(available));
        setKnownTotal(eligible.totalCount);
        void refetchPositions();
      } else {
        setSelectionError("select-all");
      }
      setPendingAll(null);
      removalEvidence.current?.unsubscribe();
      removalEvidence.current = null;
      selectingAllRef.current = false;
      setSelectingAll(false);
    } else if (allPools.isError) {
      setPendingAll(null);
      removalEvidence.current?.unsubscribe();
      removalEvidence.current = null;
      selectingAllRef.current = false;
      setSelectingAll(false);
      setSelectionError("select-all");
    }
  }, [
    address,
    allPools.data,
    allPools.isError,
    allPools.isFetched,
    currentChainId,
    pendingAll,
    queryClient,
    refetchPositions,
  ]);

  useEffect(() => {
    if (entry.current.positionId !== positionId) entry.current = { positionId, handled: false };
    if (!positionId || entry.current.handled || !address) return;
    const removals = queryClient.getQueryData<ConfirmedPositionRemoval[]>(
      confirmedPositionRemovalsKey(currentChainId, address),
    ) ?? [];
    const currentPagePosition = pagePositions.find(position => position.lpTokenId === positionId);
    const linked = linkedPositions.find(position =>
      position.lpTokenId === positionId &&
      position.owner.toLowerCase() === address.toLowerCase() &&
      !position.closed && !position.staked &&
      (!poolPath || position.poolPath === poolPath),
    );
    const candidate = currentPagePosition || (linked && PositionConverter.convertPositions([linked])[0]);
    const displayPosition = candidate && !removals.some(
      removal => removal.lpTokenId === candidate.lpTokenId && removal.poolPath === candidate.poolPath,
    ) ? candidate : undefined;
    if (!displayPosition) return;
    entry.current.handled = true;
    setSelectedPositions(previous =>
      previous.some(position => position.lpTokenId === displayPosition.lpTokenId) ? previous : [...previous, displayPosition],
    );
  }, [address, currentChainId, linkedPositions, pagePositions, poolPath, positionId, queryClient]);

  const { openModal } = useStakePositionModal({
    positions: selectedPositions,
    selectedIds: checkedList,
    refetchPositions: async () => {
      await refetchPositions();
    },
    onDeselect: ids => setSelectedPositions(previous => previous.filter(position => !ids.includes(position.lpTokenId))),
  });

  const checkedAll = total > 0 && selectedPositions.length === total &&
    pagePositions.every(position => checkedList.includes(position.lpTokenId));

  const onCheckedItem = useCallback((checked: boolean, id: string) => {
    setSelectionError(null);
    setSelectedPositions(previous => {
      if (!checked) return previous.filter(position => position.lpTokenId !== id);
      const position = pagePositions.find(item => item.lpTokenId === id);
      return !position || previous.some(item => item.lpTokenId === id) ? previous : [...previous, position];
    });
  }, [pagePositions]);

  const onCheckedAll = useCallback(async (checked: boolean, retryMissing = false) => {
    if (!checked) {
      setSelectionError(null);
      setSelectedPositions([]);
      return;
    }
    if (!address || selectingAllRef.current) return;
    selectingAllRef.current = true;
    setSelectingAll(true);
    setSelectionError(null);
    const removalKey = confirmedPositionRemovalsKey(currentChainId, address);
    const evidence: ConfirmedPositionRemoval[] = [];
    const collectRemovals = () => {
      for (const removal of queryClient.getQueryData<ConfirmedPositionRemoval[]>(removalKey) ?? []) {
        if (!evidence.some(item => item.txHash === removal.txHash &&
          item.lpTokenId === removal.lpTokenId && item.poolPath === removal.poolPath)) {
          evidence.push(removal);
        }
      }
    };
    const unsubscribe = queryClient.getQueryCache().subscribe(event => {
      if (event.query.queryKey.length === removalKey.length &&
        event.query.queryKey.every((value: unknown, index: number) => value === removalKey[index])) collectRemovals();
    });
    removalEvidence.current = { removals: evidence, unsubscribe };
    collectRemovals();
    try {
      const result = await positionRepository.getAllPositionsByAddress(address, {
        poolPath: poolPath ? encodeURIComponent(poolPath) : undefined,
        withClosed: false,
        withAvailableStake: true,
        staked: false,
      });
      const removals = evidence;
      const eligible = projectConfirmedPositionRemovals(
        { ...result, completePositions: result.positions },
        removals,
        false,
      ) ?? result;
      if (eligible.positions.length !== eligible.totalCount) throw new Error("Incomplete position list response");
      if (eligible.positions.some(position =>
        position.closed || position.staked || position.owner.toLowerCase() !== address.toLowerCase() ||
        (poolPath && position.poolPath !== poolPath)
      )) {
        throw new Error("Invalid position in select-all response");
      }
      if (mounted.current) setPendingAll({ positions: eligible.positions, totalCount: eligible.totalCount, retryMissing });
    } catch (error) {
      console.error("Failed to select positions:", error);
      unsubscribe();
      if (removalEvidence.current?.unsubscribe === unsubscribe) removalEvidence.current = null;
      selectingAllRef.current = false;
      if (mounted.current) {
        setSelectingAll(false);
        setSelectionError("select-all");
      }
    }
  }, [address, currentChainId, poolPath, positionRepository, queryClient]);

  const submitPosition = useCallback(async () => {
    if (!connected) {
      connectAccount();
      return;
    }
    if (!address || !selectedPositions.length || selectingAllRef.current) return;
    const visible = new Set(pagePositions.map(position => position.lpTokenId));
    const offPage = selectedPositions.filter(position => !visible.has(position.lpTokenId));
    if (offPage.length) {
      selectingAllRef.current = true;
      setSelectingAll(true);
      setSelectionError(null);
      try {
        const { invalid, unavailable } = await checkStakeSelection(offPage, address, id => positionRepository.getPositionById(id));
        if (!mounted.current) return;
        if (invalid.size) {
          setSelectedPositions(previous => previous.filter(position => !invalid.has(position.lpTokenId)));
          void refetchPositions();
        }
        if (invalid.size || unavailable) {
          setSelectionError("validation");
          return;
        }
      } finally {
        selectingAllRef.current = false;
        if (mounted.current) setSelectingAll(false);
      }
    }
    openModal();
  }, [address, connected, connectAccount, openModal, pagePositions, positionRepository, refetchPositions, selectedPositions]);

  const linkedEligible = linkedQuery.data && address &&
    linkedQuery.data.lpTokenId === positionId &&
    linkedQuery.data.owner.toLowerCase() === address.toLowerCase() &&
    !linkedQuery.data.closed && !linkedQuery.data.staked &&
    (!poolPath || linkedQuery.data.poolPath === poolPath);
  const linkedError = !!positionId && !entry.current.handled &&
    (linkedQuery.isError || linkedPools.isError || (!!linkedEligible && linkedPools.isMissing));
  const onRetry = useCallback(() => {
    if (isError) void refetchPositions();
    if (linkedQuery.isError) void linkedQuery.refetch();
    if (linkedError && (linkedPools.isError || linkedPools.isMissing)) void linkedPools.refetch(true);
    if (selectionError === "select-all") void onCheckedAll(true, true);
    if (selectionError === "validation") {
      setSelectionError(null);
      void submitPosition();
    }
  }, [isError, linkedError, linkedPools, linkedQuery, onCheckedAll, refetchPositions, selectionError, submitPosition]);

  return (
    <StakePosition
      unstakedPositions={pagePositions}
      selectedPositions={selectedPositions}
      checkedList={checkedList}
      onCheckedItem={onCheckedItem}
      onCheckedAll={onCheckedAll}
      checkedAll={checkedAll}
      submitPosition={submitPosition}
      isEmpty={!connected || (isFetchedPosition && totalPositionCount === 0)}
      isLoading={loading && !isError}
      isError={isError || !!selectionError || linkedError}
      onRetry={onRetry}
      isSelectingAll={selectingAll}
      connected={connected}
      currentPage={page}
      totalPages={totalPages}
      onPageChange={setPage}
      onOpenVideoGuide={onOpenVideoGuide}
    />
  );
};

export default StakePositionContainer;
