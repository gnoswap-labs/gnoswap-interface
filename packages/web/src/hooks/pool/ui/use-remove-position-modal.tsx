import { useAtom } from "jotai";
import { useCallback } from "react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CommonState } from "@states/index";

import RemovePositionModalContainer from "../../../layouts/pool/pool-remove/containers/remove-position-modal-container/RemovePositionModalContainer";

export interface Props {
  poolPath: string | null;
  selectedIds: number[];
}

export const useRemovePositionModal = ({ poolPath, selectedIds }: Props) => {
  const { account, currentChainId } = useWallet();
  const positionId = useCustomRouter().getPositionId();
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  const openModal = useCallback(() => {
    setOpenedModal(true);
    setModalContent(
      <RemovePositionModalContainer
        poolPath={poolPath}
        selectedIds={selectedIds}
        openedAddress={account?.address}
        openedChainId={currentChainId}
        openedPositionId={positionId}
      />,
    );
  }, [poolPath, selectedIds, account?.address, currentChainId, positionId, setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
