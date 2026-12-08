import { useAtom } from "jotai";
import { useCallback, useMemo } from "react";

import { PoolPositionModel } from "@models/position/pool-position-model";
import { CommonState } from "@states/index";

import StakePositionModalContainer from "@layouts/pool/pool-stake/containers/stake-position-modal-container/StakePositionModalContainer";

export interface Props {
  positions: PoolPositionModel[];
  selectedIds: string[];
  refetchPositions: () => Promise<void>;
  onDeselect?: (ids: string[]) => void;
}

export const useStakePositionModal = ({ positions, selectedIds, refetchPositions, onDeselect }: Props) => {
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  const selectedPositions = useMemo(() => {
    return positions.filter(position => selectedIds.includes(position.lpTokenId));
  }, [positions, selectedIds]);

  const openModal = useCallback(() => {
    setOpenedModal(true);
    setModalContent(
      <StakePositionModalContainer positions={selectedPositions} refetchPositions={refetchPositions} onDeselect={onDeselect} />,
    );
  }, [onDeselect, refetchPositions, selectedPositions, setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
