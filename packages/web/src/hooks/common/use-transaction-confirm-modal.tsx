import { useSetAtom } from "jotai";
import { useCallback, useRef } from "react";

import { CommonState } from "@states/index";

export interface TransactionConfirmModalResponse {
  openModal: () => void;
  closeModal: () => void;
  update: (data: CommonState.TransactionModal) => void;
}

export const useTransactionConfirmModal = (): TransactionConfirmModalResponse => {
  const setOpenedModal = useSetAtom(CommonState.openedTransactionModal);
  const setModalData = useSetAtom(CommonState.transactionModalData);
  const callerPath = useRef<string>();
  callerPath.current = globalThis.window?.location.pathname;
  const isCurrentPage = useCallback(() => callerPath.current === globalThis.window?.location.pathname, []);

  const openModal = useCallback(() => {
    if (isCurrentPage()) setOpenedModal(true);
  }, [isCurrentPage, setOpenedModal]);
  const update = useCallback(
    (data: CommonState.TransactionModal) => {
      if (isCurrentPage()) setModalData(data);
    },
    [isCurrentPage, setModalData],
  );
  const closeModal = useCallback(() => {
    setOpenedModal(false);
    setModalData(null);
  }, [setOpenedModal, setModalData]);

  return { openModal, closeModal, update };
};
