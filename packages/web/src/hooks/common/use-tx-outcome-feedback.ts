import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import type { DexEventType } from "@repositories/common";
import type { TxOutcome } from "@utils/tx-outcome";

import { useBroadcastHandler } from "./use-broadcast-handler";
import { useClearModal } from "./use-clear-modal";
import { useMessage } from "./use-message";

type TxMessageData = Parameters<ReturnType<typeof useMessage>["getMessage"]>[2];

interface TxFeedbackOptions {
  event: DexEventType;
  onSuccessClose?: () => void;
  onFailureClose?: (() => void) | null;
}

export function useTxOutcomeFeedback({ event, onSuccessClose, onFailureClose }: TxFeedbackOptions) {
  const { beginBroadcast } = useBroadcastHandler();
  const { walletClient } = useWallet();
  const { getMessage } = useMessage();
  const clearModal = useClearModal();

  const failureCallback = onFailureClose === null ? undefined : (onFailureClose ?? clearModal);

  return () => {
    const { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected } = beginBroadcast();

    // The social wallet shows its own approval modal, so only Adena gets the pending modal.
    function showPending(messageData: TxMessageData) {
      if (walletClient?.getWalletType() !== "ADENA") {
        return;
      }
      broadcastLoading(getMessage(event, "pending", messageData));
    }

    function show(outcome: TxOutcome, messageData: TxMessageData = {}) {
      switch (outcome.kind) {
        case "success":
          broadcastSuccess(getMessage(event, "success", messageData, outcome.txHash), onSuccessClose);
          break;
        case "rejected":
          broadcastRejected(getMessage(event, "error", messageData), failureCallback);
          break;
        case "failed":
        case "error":
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, failureCallback);
          break;
      }
    }

    return { show, showPending };
  };
}
