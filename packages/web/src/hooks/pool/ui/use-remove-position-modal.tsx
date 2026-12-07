import { useAtom } from "jotai";
import { useCallback } from "react";

import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CommonState } from "@states/index";

import RemovePositionModalContainer from "../../../layouts/pool/pool-remove/containers/remove-position-modal-container/RemovePositionModalContainer";

export interface Props {
  poolPath: string | null;
  selectedIds: number[];
}

export const useRemovePositionModal = ({ poolPath, selectedIds }: Props) => {
  const { account, currentChainId } = useWallet();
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
      />,
    );
  }, [poolPath, selectedIds, account?.address, currentChainId, setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
