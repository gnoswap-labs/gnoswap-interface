import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { PositionConverter } from "@services/converters/position";

import { VideoGuideType } from "@constants/video-guide.constant";
import { useStakePositionModal } from "@hooks/pool/ui/use-stake-position-modal";
import StakePosition from "../../components/stake-position/StakePosition";

interface StakePositionContainerProps {
  onOpenVideoGuide: (type: VideoGuideType) => void;
}

const StakePositionContainer: React.FC<StakePositionContainerProps> = ({ onOpenVideoGuide }) => {
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();
  const { connected, account, connectAccount } = useWallet();
  const {
    positions: allPosition,
    isFetchedPosition: isFetched,
    loading: isLoadingAllPositions,
    refetch: refetchPositions,
  } = usePositionData({
    poolPath: poolPath || undefined,
    withClosed: false,
    withAvailableStake: true,
    fetchAll: true,
  });
  const [checkedList, setCheckedList] = useState<number[]>([]);
  const handledEntry = useRef<{ poolPath: typeof poolPath; positionId: typeof positionId }>();

  const positionList: PoolPositionModel[] = useMemo(() => {
    return PositionConverter.convertPositions(allPosition);
  }, [allPosition]);

  // For this domain only show `closed = false` && `staked = false` position
  const unstakedPositions = useMemo(() => {
    const baseList = positionList.filter(position => !position.staked);
    if (!poolPath) {
      return baseList;
    }
    return baseList.filter(position => position.poolPath === poolPath);
  }, [positionList, poolPath]);

  useEffect(() => {
    if (!connected || !account?.address || !isFetched || !positionId) return;
    if (handledEntry.current?.positionId === positionId && handledEntry.current?.poolPath === poolPath) return;
    const id = Number(positionId);
    if (!unstakedPositions.some(position => position.id === id)) return;
    handledEntry.current = { poolPath, positionId };
    setCheckedList(prev => (prev.includes(id) ? prev : [...prev, id]));
  }, [connected, account?.address, isFetched, poolPath, positionId, unstakedPositions]);

  // Drop ids no longer present in the current unstakedPositions list.
  useEffect(() => {
    setCheckedList(prev => {
      const validIds = new Set(unstakedPositions.map(position => position.id));
      const next = prev.filter(id => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [unstakedPositions]);

  // Source of truth for what will be staked. Mixed-pool selection is allowed —
  // downstream consumers (modal token list, toast) group by pool/token path
  // rather than assuming a single shared pool.
  const selectedPositions = useMemo(() => {
    return unstakedPositions.filter(position => checkedList.includes(position.id));
  }, [unstakedPositions, checkedList]);

  const { openModal } = useStakePositionModal({
    positions: selectedPositions,
    selectedIds: checkedList,
    refetchPositions: async () => {
      await refetchPositions();
    },
  });

  const checkedAll = useMemo(() => {
    if (unstakedPositions.length === 0) {
      return false;
    }
    return unstakedPositions.length === selectedPositions.length;
  }, [unstakedPositions.length, selectedPositions.length]);

  const onCheckedItem = useCallback((isChecked: boolean, id: number) => {
    if (isChecked) {
      return setCheckedList(prev => (prev.includes(id) ? prev : [...prev, id]));
    }
    return setCheckedList(prev => prev.filter(el => el !== id));
  }, []);

  const onCheckedAll = useCallback(() => {
    if (checkedAll) {
      setCheckedList([]);
      return;
    }
    setCheckedList(unstakedPositions.map(position => position.id));
  }, [checkedAll, unstakedPositions]);

  const submitPosition = useCallback(() => {
    if (!connected) {
      connectAccount();
      return;
    }
    if (selectedPositions.length === 0) {
      return;
    }
    openModal();
  }, [openModal, connected, connectAccount, selectedPositions.length]);

  const isEmpty = useMemo(() => {
    if (!connected) return true;
    return unstakedPositions.length === 0 && isFetched;
  }, [connected, isFetched, unstakedPositions.length]);

  return (
    <StakePosition
      unstakedPositions={unstakedPositions}
      checkedList={checkedList}
      onCheckedItem={onCheckedItem}
      onCheckedAll={onCheckedAll}
      checkedAll={checkedAll}
      submitPosition={submitPosition}
      isEmpty={isEmpty}
      isLoading={isLoadingAllPositions}
      connected={connected}
      onOpenVideoGuide={onOpenVideoGuide}
    />
  );
};

export default StakePositionContainer;
