import { useAtom } from "jotai";
import { useCallback, useMemo } from "react";

import { PoolPositionModel } from "@models/position/pool-position-model";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CommonState } from "@states/index";

import UnstakePositionModalContainer from "@layouts/pool/pool-unstake/containers/unstake-position-modal-container/UnstakePositionModalContainer";

interface Props {
  positions: PoolPositionModel[];
  selectedIds: number[];
  refetchPositions: () => Promise<void>;
  isSelectionEligible: (ids: number[]) => boolean;
}

export const useUnstakePositionModal = ({ positions, selectedIds, refetchPositions, isSelectionEligible }: Props) => {
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);
  const { account, currentChainId } = useWallet();
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();

  const selectedPositions = useMemo(() => {
    return positions.filter(position => selectedIds.includes(position.id));
  }, [positions, selectedIds]);

  const openModal = useCallback(() => {
    setOpenedModal(true);
    setModalContent(
      <UnstakePositionModalContainer
        positions={selectedPositions}
        refetchPositions={refetchPositions}
        openedAddress={account?.address}
        openedChainId={currentChainId}
        openedPoolPath={poolPath}
        openedPositionId={positionId}
        isSelectionEligible={isSelectionEligible}
      />,
    );
  }, [account?.address, currentChainId, isSelectionEligible, poolPath, positionId, refetchPositions, selectedPositions, setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
