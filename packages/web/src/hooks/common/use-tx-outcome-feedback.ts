import { useStore } from "jotai";

import { BROADCAST_ERROR_VALUE, outcomeUnknownError } from "@common/errors/broadcast/broadcast-error";
import type { DexEventType } from "@repositories/common";
import { WalletState } from "@states/index";
import type { TxOutcome } from "@utils/tx-outcome";
import { isAdenaWalletType } from "src/types/wallet.types";

import { useBroadcastHandler } from "./use-broadcast-handler";
import { useClearModal } from "./use-clear-modal";
import { useMessage } from "./use-message";

type TxMessageData = Parameters<ReturnType<typeof useMessage>["getMessage"]>[2];

interface TxFeedbackOptions {
  /** Event whose pending, success and error messages the modals show. */
  event: DexEventType;
  /** Runs when the user closes a success result. */
  onSuccessClose: () => void;
  /** Whether closing a rejected, failed or error result also closes the form. Defaults to false. */
  closeFormOnFailure?: boolean;
}

/** Transaction feedback for one submission. */
export interface TxFeedback {
  /** Opens the pending modal while Adena, the extension or the mobile app, asks for approval. */
  showPending(messageData: TxMessageData): void;
  /** Opens the result modal for the outcome. */
  showResult(outcome: TxOutcome, messageData?: TxMessageData): void;
}

/**
 * Returns a function that starts the feedback for one submission.
 *
 * Call it when the user submits, before the first `await`. A result that arrives after the user leaves the page is dropped.
 */
export function useTxOutcomeFeedback({
  event,
  onSuccessClose,
  closeFormOnFailure,
}: TxFeedbackOptions): () => TxFeedback {
  const { beginBroadcast } = useBroadcastHandler();
  const store = useStore();
  const { getMessage } = useMessage();
  const clearModal = useClearModal();

  const failureCallback = closeFormOnFailure ? clearModal : undefined;

  return () => {
    const { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected } = beginBroadcast();

    function showPending(messageData: TxMessageData) {
      if (!isAdenaWalletType(store.get(WalletState.client)?.getWalletType())) {
        return;
      }
      broadcastLoading(getMessage(event, "pending", messageData));
    }

    function showResult(outcome: TxOutcome, messageData: TxMessageData = {}) {
      switch (outcome.kind) {
        case "success":
          broadcastSuccess(getMessage(event, "success", messageData, outcome.txHash), onSuccessClose);
          break;
        case "rejected":
          broadcastRejected(getMessage(event, "error", messageData), failureCallback);
          break;
        case "unknown":
          broadcastError(outcomeUnknownError(outcome.pendingBroadcastId), failureCallback);
          break;
        case "failed":
        case "error":
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, failureCallback);
          break;
      }
    }

    return { showPending, showResult };
  };
}
