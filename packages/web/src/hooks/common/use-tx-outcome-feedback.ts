import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import type { DexEventType } from "@repositories/common";
import type { TxOutcome } from "@utils/tx-outcome";

import type { BroadcastHandler } from "./use-broadcast-handler";
import { useClearModal } from "./use-clear-modal";
import { useMessage } from "./use-message";

export type TxMessageData = Parameters<ReturnType<typeof useMessage>["getMessage"]>[2];

interface TxFeedback {
  outcome: TxOutcome;
  event: DexEventType;
  messageData: TxMessageData;
  txHash?: string;
  onSuccessClose: () => void;
}

export function useTxOutcomeFeedback(broadcast: BroadcastHandler) {
  const { getMessage } = useMessage();
  const clearModal = useClearModal();

  function showPending(event: DexEventType, messageData: TxMessageData) {
    broadcast.broadcastLoading(getMessage(event, "pending", messageData));
  }

  function show({ outcome, event, messageData, txHash, onSuccessClose }: TxFeedback) {
    switch (outcome) {
      case "success":
        setTimeout(() => {
          if (txHash) {
            broadcast.broadcastSuccess(getMessage(event, "success", messageData, txHash), onSuccessClose);
          } else {
            broadcast.broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onSuccessClose);
          }
          broadcast.openModal();
        }, 1000);
        return;
      case "rejected":
        broadcast.broadcastRejected(getMessage(event, "error", messageData), clearModal);
        break;
      case "error":
        broadcast.broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
        break;
    }
    broadcast.openModal();
  }

  return { show, showPending };
}
