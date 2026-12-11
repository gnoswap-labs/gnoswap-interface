import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useMakePoolPositions } from "@query/positions";
import { useGetStakedPositionsInfinite } from "@query/positions/use-get-staked-positions-infinite";
import { PositionConverter } from "@services/converters/position";

import { useRemovePositionModal } from "@hooks/pool/ui/use-remove-position-modal";
import RemoveLiquidity from "../../components/remove-liquidity/RemoveLiquidity";

interface RemoveLiquiditySelectionProps {
  poolPath: string | null;
  positionId: string | null;
  connected: boolean;
}

const RemoveLiquiditySelection: React.FC<RemoveLiquiditySelectionProps> = ({ poolPath, positionId, connected }) => {
  const [checkedList, setCheckedList] = useState<string[]>(positionId ? [positionId] : []);
  const [pendingPositionId, setPendingPositionId] = useState<string | null>(positionId);
  const [retryingEligible, setRetryingEligible] = useState(false);
  const {
    positions: eligiblePositions,
    loading: isLoadingPositions,
    isError,
    isPositionDataAvailable,
    refetch: refetchEligible,
  } = usePositionData({
    poolPath,
    withClosed: false,
    staked: false,
    fetchAll: true,
    queryOption: {
      enabled: !!poolPath,
      retry: false,
    },
  });

  const { pools, isFetchedPools, isError: isPoolError, updatePools } = usePoolData();
  const stakedQuery = useGetStakedPositionsInfinite({
    poolPath: poolPath ?? undefined,
    enabled: connected && !!poolPath,
  });
  const retryStakedPage = useRef(false);
  const loadMoreStaked = useCallback(async () => {
    const result = await stakedQuery.fetchNextPage();
    retryStakedPage.current = result.isError;
  }, [stakedQuery.fetchNextPage]);
  useEffect(() => {
    if (!stakedQuery.isError && !stakedQuery.isFetching) retryStakedPage.current = false;
  }, [stakedQuery.isError, stakedQuery.isFetching]);
  const { data: mappedStakedPositions } = useMakePoolPositions(
    stakedQuery.positions,
    pools,
    !!stakedQuery.data,
    isFetchedPools,
  );
  const retryEligible = useCallback(async () => {
    setRetryingEligible(true);
    try {
      if (isPoolError) void updatePools();
      await refetchEligible();
    } finally {
      setRetryingEligible(false);
    }
  }, [isPoolError, refetchEligible, updatePools]);
  const unstakedPositions: PoolPositionModel[] = useMemo(
    () => connected
      ? PositionConverter.convertPositions(eligiblePositions.filter(position => position.poolPath === poolPath && !position.staked && !position.closed))
      : [],
    [connected, eligiblePositions, poolPath],
  );
  const stakedPositions = useMemo(() => {
    if (!connected) return [];
    const eligibleIds = new Set(unstakedPositions.map(position => position.lpTokenId));
    return PositionConverter.convertPositions(mappedStakedPositions).filter(position => !eligibleIds.has(position.lpTokenId));
  }, [connected, mappedStakedPositions, unstakedPositions]);

  useEffect(() => {
    if (!isPositionDataAvailable || isLoadingPositions || isError) return;
    const eligibleIds = new Set(unstakedPositions.map(position => position.lpTokenId));
    setCheckedList(previous => {
      const next = previous.filter(id => eligibleIds.has(id) || id === pendingPositionId);
      return next.length === previous.length ? previous : next;
    });
    if (pendingPositionId !== null && eligibleIds.has(pendingPositionId)) {
      setPendingPositionId(null);
    }
  }, [isPositionDataAvailable, isLoadingPositions, isError, pendingPositionId, unstakedPositions]);

  const checkedIds = useMemo(() => new Set(checkedList), [checkedList]);
  const selectedIds = useMemo(
    () => unstakedPositions.filter(position => checkedIds.has(position.lpTokenId)).map(position => position.lpTokenId),
    [checkedIds, unstakedPositions],
  );

  const { openModal } = useRemovePositionModal({ poolPath, selectedIds });

  const checkedAll = unstakedPositions.length > 0 && selectedIds.length === unstakedPositions.length;

  const onCheckedItem = useCallback((isChecked: boolean, id: string) => {
    setCheckedList(previous =>
      isChecked ? (previous.includes(id) ? previous : [...previous, id]) : previous.filter(item => item !== id),
    );
  }, []);

  const onCheckedAll = useCallback(
    (isChecked: boolean) => {
      setCheckedList(isChecked ? unstakedPositions.map(position => position.lpTokenId) : []);
    },
    [unstakedPositions],
  );

  const removeLiquidity = useCallback(() => {
    openModal();
  }, [openModal]);

  return (
    <RemoveLiquidity
      stakedPositions={stakedPositions}
      stakedLoading={connected && !!poolPath && stakedQuery.isInitialLoading}
      stakedError={stakedQuery.isError}
      stakedFetchingNextPage={stakedQuery.isFetchingNextPage}
      hasMoreStaked={!!stakedQuery.hasNextPage}
      loadMoreStaked={() => { void loadMoreStaked(); }}
      retryStaked={() => { void (retryStakedPage.current ? loadMoreStaked() : stakedQuery.refetch()); }}
      retryEligible={() => { void retryEligible(); }}
      retryingEligible={retryingEligible}
      unstakedPositions={unstakedPositions}
      checkedList={selectedIds}
      onCheckedItem={onCheckedItem}
      onCheckedAll={onCheckedAll}
      checkedAll={checkedAll}
      removeLiquidity={removeLiquidity}
      isLoading={isLoadingPositions || retryingEligible}
      isError={isError}
    />
  );
};

const RemoveLiquidityContainer: React.FC = () => {
  const router = useCustomRouter();
  const { connected, account, currentChainId } = useWallet();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();
  const scope = JSON.stringify([connected, account?.address, currentChainId, poolPath, positionId]);

  return <RemoveLiquiditySelection key={scope} poolPath={poolPath} positionId={positionId} connected={connected} />;
};

export default RemoveLiquidityContainer;
