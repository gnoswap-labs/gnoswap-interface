import React from "react";
import { useSetAtom } from "jotai";

import ConnectAdenaMobileContainer from "@containers/connect-wallet-container/ConnectAdenaMobileContainer";
import { CommonState } from "@states/index";

export const useConnectAdenaMobileModal = () => {
  const setOpenedModal = useSetAtom(CommonState.openedModal);
  const setModalContent = useSetAtom(CommonState.modalContent);

  /** Takes a pairing already under way: a phone browser opens the wallet only right after a tap. */
  const openModal = React.useCallback(
    (connection: Promise<unknown>) => {
      setOpenedModal(true);
      setModalContent(<ConnectAdenaMobileContainer connection={connection} />);
    },
    [setOpenedModal, setModalContent],
  );

  return { openModal };
};
