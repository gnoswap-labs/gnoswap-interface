import { atom, useAtom, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PoolPositionModel } from "@models/position/pool-position-model";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CommonState } from "@states/index";

import UnstakePositionModalContainer from "@layouts/pool/pool-unstake/containers/unstake-position-modal-container/UnstakePositionModalContainer";

interface Props {
  positions: PoolPositionModel[];
  selectedIds: number[];
  canSelect: boolean;
  refetchPositions: () => Promise<void>;
  isSelectionEligible: (ids: number[]) => boolean;
}

export const useUnstakePositionModal = ({
  positions,
  selectedIds,
  canSelect,
  refetchPositions,
  isSelectionEligible,
}: Props) => {
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);
  const [eligibilityAtom] = useState(() => atom(false));
  const setEligibility = useSetAtom(eligibilityAtom);
  const openedIds = useRef<number[] | null>(null);
  const { account, currentChainId } = useWallet();
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();

  const selectedPositions = useMemo(() => {
    return positions.filter(position => selectedIds.includes(position.id));
  }, [positions, selectedIds]);

  const openedSelectionEligible = !!openedIds.current && canSelect && isSelectionEligible(openedIds.current);
  useEffect(() => {
    if (openedIds.current) setEligibility(openedSelectionEligible);
  }, [openedSelectionEligible, setEligibility]);

  useEffect(() => () => setEligibility(false), [setEligibility]);

  const openModal = useCallback(() => {
    openedIds.current = selectedPositions.map(position => position.id);
    setEligibility(isSelectionEligible(openedIds.current));
    setOpenedModal(true);
    setModalContent(
      <UnstakePositionModalContainer
        positions={selectedPositions}
        refetchPositions={refetchPositions}
        openedAddress={account?.address}
        openedChainId={currentChainId}
        openedPoolPath={poolPath}
        openedPositionId={positionId}
        eligibilityAtom={eligibilityAtom}
        isSelectionEligible={isSelectionEligible}
      />,
    );
  }, [
    account?.address,
    currentChainId,
    eligibilityAtom,
    isSelectionEligible,
    poolPath,
    positionId,
    refetchPositions,
    selectedPositions,
    setEligibility,
    setModalContent,
    setOpenedModal,
  ]);

  return {
    openModal,
  };
};
