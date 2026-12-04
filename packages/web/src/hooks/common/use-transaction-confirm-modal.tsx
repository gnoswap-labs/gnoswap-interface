import { useSetAtom } from "jotai";
import { useCallback } from "react";

import { CommonState } from "@states/index";

export interface TransactionConfirmModalResponse {
  openModal: () => void;
  closeModal: () => void;
  update: (data: CommonState.TransactionModal) => void;
}

export const useTransactionConfirmModal = (): TransactionConfirmModalResponse => {
  const setOpenedModal = useSetAtom(CommonState.openedTransactionModal);
  const update = useSetAtom(CommonState.transactionModalData);

  const openModal = useCallback(() => setOpenedModal(true), [setOpenedModal]);
  const closeModal = useCallback(() => {
    setOpenedModal(false);
    update(null);
  }, [setOpenedModal, update]);

  return { openModal, closeModal, update };
};
