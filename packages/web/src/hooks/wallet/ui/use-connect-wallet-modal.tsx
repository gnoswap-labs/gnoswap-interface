import ConnectWalletContainer from "@containers/connect-wallet-container/ConnectWalletContainer";
import { CommonState } from "@states/index";
import { useSetAtom } from "jotai";
import { useCallback } from "react";

export interface Props {
  openModal: () => void;
}

export const useConnectWalletModal = (): Props => {
  const setOpenedModal = useSetAtom(CommonState.openedModal);
  const setModalContent = useSetAtom(CommonState.modalContent);

  const openModal = useCallback(() => {
    setOpenedModal(true);
    setModalContent(<ConnectWalletContainer />);
  }, [setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
