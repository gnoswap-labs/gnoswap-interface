import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PositionConverter } from "@services/converters/position";

import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import ManagedPositionError from "@layouts/pool/common/managed-position-error/ManagedPositionError";
import UnstakeLiquidity from "../../components/unstake-liquidity/UnstakeLiquidity";

interface UnstakeLiquiditySelectionProps {
  poolPath: string | null;
  positionId: string | null;
  connected: boolean;
}

const UnstakeLiquiditySelection: React.FC<UnstakeLiquiditySelectionProps> = ({ poolPath, positionId, connected }) => {
  const {
    positions: allPosition,
    loading: isPositionsLoading,
    isError,
    isFetchedPosition,
    isFetchingPosition,
    refetch: refetchPositions,
  } = usePositionData({
    poolPath,
    staked: true,
    fetchAll: true,
    queryOption: {
      enabled: !!poolPath && connected,
    },
  });

  const positionList: PoolPositionModel[] = useMemo(() => {
    return PositionConverter.convertPositions(allPosition);
  }, [allPosition]);

  const [checkedList, setCheckedList] = useState<number[]>(positionId ? [Number(positionId)] : []);

  const stakedPositions = useMemo(
    () => positionList.filter(item => item.staked && item.poolPath === poolPath),
    [positionList, poolPath],
  );
  const canSelect = connected && !isError && isFetchedPosition && !isPositionsLoading && !isFetchingPosition;
  useEffect(() => {
    if (!canSelect) return;
    setCheckedList(previous => {
      const eligibleIds = new Set(stakedPositions.map(position => position.id));
      const next = previous.filter(id => eligibleIds.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [canSelect, stakedPositions]);
  const currentSelection = useRef({ canSelect, stakedPositions });
  currentSelection.current = { canSelect, stakedPositions };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isSelectionEligible = useCallback((ids: number[]) => {
    const current = currentSelection.current;
    return mounted.current && current.canSelect && ids.length > 0 &&
      ids.every(id => current.stakedPositions.some(position => position.id === id));
  }, []);

  const { openModal } = useUnstakePositionModal({
    positions: stakedPositions,
    selectedIds: checkedList,
    canSelect,
    isSelectionEligible,
    refetchPositions: async () => {
      await refetchPositions();
    },
  });

  const checkedAll = useMemo(() => {
    if (stakedPositions.length === 0) {
      return false;
    }
    return stakedPositions.every(position => checkedList.includes(position.id));
  }, [stakedPositions, checkedList]);

  const onCheckedItem = useCallback(
    (isChecked: boolean, id: number) => {
      if (!canSelect) return;
      if (isChecked) {
        return setCheckedList((prev: number[]) => [...prev, id]);
      }
      if (!isChecked && checkedList.includes(id)) {
        return setCheckedList(checkedList.filter(el => el !== id));
      }
    },
    [canSelect, checkedList],
  );

  const onCheckedAll = useCallback(() => {
    if (!canSelect) return;
    if (checkedAll) {
      setCheckedList([]);
      return;
    }
    const checkedList = stakedPositions.map(stakedPosition => stakedPosition.id);
    setCheckedList(checkedList);
  }, [canSelect, checkedAll, stakedPositions]);

  const handleConfirmUnstake = useCallback(() => {
    if (isSelectionEligible(checkedList)) openModal();
  }, [checkedList, isSelectionEligible, openModal]);

  if (isError && !isFetchedPosition) {
    return <ManagedPositionError status="error" retry={async () => { await refetchPositions(); }} />;
  }

  return (
    <>
      {isError && <ManagedPositionError status="error" retry={async () => { await refetchPositions(); }} />}
      <UnstakeLiquidity
        stakedPositions={stakedPositions}
        checkedList={checkedList}
        onCheckedItem={onCheckedItem}
        onCheckedAll={onCheckedAll}
        checkedAll={checkedAll}
        handleConfirmUnstake={handleConfirmUnstake}
        isLoading={isPositionsLoading || !isFetchedPosition}
        isSelectionDisabled={!canSelect}
        isConfirmationDisabled={checkedList.some(id => !stakedPositions.some(position => position.id === id))}
      />
    </>
  );
};

const UnstakeLiquidityContainer: React.FC = () => {
  const router = useCustomRouter();
  const { connected, account, currentChainId } = useWallet();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();
  const scope = JSON.stringify([connected, account?.address, currentChainId, poolPath, positionId]);

  return (
    <UnstakeLiquiditySelection
      key={scope}
      poolPath={poolPath}
      positionId={positionId}
      connected={connected && !!account?.address}
    />
  );
};

export default UnstakeLiquidityContainer;
