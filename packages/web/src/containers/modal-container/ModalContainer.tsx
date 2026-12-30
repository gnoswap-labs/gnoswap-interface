import React, { useCallback, useEffect, useMemo } from "react";
import Router from "next/router";
import { useAtom, useSetAtom } from "jotai";

import { removePendingBroadcast } from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { CommonState, WalletState } from "@states/index";

import { Z_INDEX } from "@styles/zIndex";
import TransactionConfirmModal from "@components/common/transaction-confirm-modal/TransactionConfirmModal";
import Modal from "@components/common/modal/Modal";

const ModalContainer: React.FC = () => {
  const setRouteVisit = useSetAtom(CommonState.routeVisit);
  const [openedModal, setOpendModal] = useAtom(CommonState.openedModal);
  const [modalContent, setModalContent] = useAtom(CommonState.modalContent);
  const [openedTransactionModal] = useAtom(CommonState.openedTransactionModal);
  const [transactionModalData] = useAtom(CommonState.transactionModalData);
  const [modalPendingBroadcasts] = useAtom(CommonState.modalPendingBroadcasts);
  const { closeModal: resetTransactionModal } = useTransactionConfirmModal();
  const [, setWalletAccount] = useAtom(WalletState.loadingConnect);

  const visible = useMemo(() => {
    return openedModal && modalContent !== null;
  }, [openedModal, modalContent]);

  const visibleTransactionModal = openedTransactionModal && transactionModalData !== null;

  usePreventScroll(visible);
  usePreventScroll(visibleTransactionModal);

  const closeModal = useCallback(() => {
    setOpendModal(false);
    setModalContent(null);
    setWalletAccount("initial");
  }, [setModalContent, setOpendModal, setWalletAccount]);

  const closeTransactionModal = useCallback(() => {
    closeModal();
    resetTransactionModal();
  }, [closeModal, resetTransactionModal]);

  // Only a warning the user saw and closed is acknowledged; leaving the page keeps its record for the next load.
  const forget = (ids?: string[]) => ids?.forEach(removePendingBroadcast);

  const dismissModal = () => {
    forget(modalPendingBroadcasts);
    closeModal();
  };

  const onDone = () => {
    forget(transactionModalData?.pendingBroadcastIds);
    resetTransactionModal();
    transactionModalData?.callback?.();
  };

  const onEscape = useCallback(() => {
    if (visibleTransactionModal) forget(transactionModalData?.pendingBroadcastIds);
    else if (visible) forget(modalPendingBroadcasts);
    closeTransactionModal();
  }, [closeTransactionModal, modalPendingBroadcasts, transactionModalData, visible, visibleTransactionModal]);

  useEscCloseModal(onEscape);

  useEffect(() => {
    const onNavigate = () => {
      setRouteVisit(visit => visit + 1);
      closeTransactionModal();
    };
    // Hash-only changes (e.g. closing a governance proposal after voting) stay on the same visit.
    Router.events.on("routeChangeComplete", onNavigate);
    return () => Router.events.off("routeChangeComplete", onNavigate);
  }, [closeTransactionModal, setRouteVisit]);

  return (
    <React.Fragment>
      {visible && (
        <Modal
          style={{
            hidden: visibleTransactionModal,
          }}
          exitClick={dismissModal}
        >
          {modalContent}
        </Modal>
      )}
      {visibleTransactionModal && (
        <Modal
          style={{
            zIndex: Z_INDEX.secondModal,
          }}
        >
          <TransactionConfirmModal data={transactionModalData} confirm={onDone} close={onDone} />
        </Modal>
      )}
    </React.Fragment>
  );
};

export default ModalContainer;
