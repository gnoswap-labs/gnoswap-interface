import React, { useCallback, useEffect, useMemo } from "react";
import Router from "next/router";
import { useAtom, useSetAtom } from "jotai";

import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { CommonState, WalletState } from "@states/index";
import { Document } from "src/types/transaction-messages.types";
import { TX_EVENTS, type TransactionApprovalModalHandlers } from "@utils/transaction-utils";

import { Z_INDEX } from "@styles/zIndex";
import TransactionConfirmModal from "@components/common/transaction-confirm-modal/TransactionConfirmModal";
import Modal from "@components/common/modal/Modal";
import TransactionApprovalModalContainer from "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer";
import { eventBus } from "@utils/event-bus";

const ModalContainer: React.FC = () => {
  const setRouteVisit = useSetAtom(CommonState.routeVisit);
  const [openedModal, setOpendModal] = useAtom(CommonState.openedModal);
  const [modalContent, setModalContent] = useAtom(CommonState.modalContent);
  const [openedTransactionModal] = useAtom(CommonState.openedTransactionModal);
  const [transactionModalData] = useAtom(CommonState.transactionModalData);
  const { closeModal: resetTransactionModal } = useTransactionConfirmModal();
  const [, setWalletAccount] = useAtom(WalletState.loadingConnect);
  const [openedApproveTransactionModal, setOpenedApproveTransactionModal] = useAtom(
    CommonState.openedApproveTransactionModal,
  );
  const [transactionApprovalModalContent, setTransactionApprovalModalContent] = useAtom(
    CommonState.transactionApprovalModalContent,
  );

  const visible = useMemo(() => {
    return openedModal && modalContent !== null;
  }, [openedModal, modalContent]);

  const visibleTransactionModal = openedTransactionModal && transactionModalData !== null;

  const visibleApproveTransactionModal = useMemo(() => {
    return openedApproveTransactionModal && transactionApprovalModalContent !== null;
  }, [openedApproveTransactionModal, transactionApprovalModalContent]);

  usePreventScroll(visible);
  usePreventScroll(visibleTransactionModal);
  usePreventScroll(visibleApproveTransactionModal);

  const closeModal = useCallback(() => {
    setOpendModal(false);
    setModalContent(null);
    setWalletAccount("initial");
  }, [setModalContent, setOpendModal, setWalletAccount]);

  const closeTransactionModal = useCallback(() => {
    closeModal();
    resetTransactionModal();
  }, [closeModal, resetTransactionModal]);

  const onDone = () => {
    resetTransactionModal();
    transactionModalData?.callback?.();
  };

  const closeApproveTransactionModal = useCallback(() => {
    setOpenedApproveTransactionModal(false);
    setTransactionApprovalModalContent(null);
  }, [setOpenedApproveTransactionModal, setTransactionApprovalModalContent]);

  useEffect(() => {
    const handlers: TransactionApprovalModalHandlers = {
      handleApprove: (document: Document) => {
        eventBus.emit(TX_EVENTS.APPROVED, document);
        closeApproveTransactionModal();
      },
      handleReject: () => {
        eventBus.emit(TX_EVENTS.REJECTED);
        closeTransactionModal();
        closeApproveTransactionModal();
      },
      cleanup: () => {
        eventBus.off(TX_EVENTS.SHOW_MODAL, handleShowModal);
      },
    };

    const handleShowModal = (document: Document) => {
      setTransactionApprovalModalContent(
        <TransactionApprovalModalContainer
          document={document}
          onApprove={handlers.handleApprove}
          onReject={handlers.handleReject}
        />,
      );
      setOpenedApproveTransactionModal(true);
    };

    eventBus.on(TX_EVENTS.SHOW_MODAL, handleShowModal);
    return handlers.cleanup;
  }, [
    closeApproveTransactionModal,
    closeTransactionModal,
    setOpenedApproveTransactionModal,
    setTransactionApprovalModalContent,
  ]);

  useEscCloseModal(closeTransactionModal);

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
          exitClick={closeModal}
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
      {visibleApproveTransactionModal && (
        <Modal
          style={{
            zIndex: Z_INDEX.thirdModal,
          }}
        >
          {transactionApprovalModalContent}
        </Modal>
      )}
    </React.Fragment>
  );
};

export default ModalContainer;
