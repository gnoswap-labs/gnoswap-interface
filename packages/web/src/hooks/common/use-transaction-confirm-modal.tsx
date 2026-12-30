import { useStore } from "jotai";
import { useCallback } from "react";

import { CommonState } from "@states/index";

export const useTransactionConfirmModal = () => {
  const store = useStore();

  const begin = useCallback(() => {
    const visit = store.get(CommonState.routeVisit);
    const isSameVisit = () => store.get(CommonState.routeVisit) === visit;
    return {
      openModal: () => {
        if (isSameVisit()) store.set(CommonState.openedTransactionModal, true);
      },
      update: (data: CommonState.TransactionModal) => {
        if (isSameVisit()) store.set(CommonState.transactionModalData, data);
      },
    };
  }, [store]);

  const closeModal = useCallback(() => {
    store.set(CommonState.openedTransactionModal, false);
    store.set(CommonState.transactionModalData, null);
  }, [store]);

  return { begin, closeModal };
};
