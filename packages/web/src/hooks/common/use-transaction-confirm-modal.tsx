import { useStore } from "jotai";
import { useCallback } from "react";

import { removePendingBroadcast } from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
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
    const pendingBroadcastId = store.get(CommonState.transactionModalData)?.pendingBroadcastId;
    if (pendingBroadcastId) removePendingBroadcast(pendingBroadcastId);
    store.set(CommonState.openedTransactionModal, false);
    store.set(CommonState.transactionModalData, null);
  }, [store]);

  return { begin, closeModal };
};
