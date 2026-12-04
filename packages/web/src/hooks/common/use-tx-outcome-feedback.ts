import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import type { DexEventType } from "@repositories/common";
import type { TxOutcome } from "@utils/tx-outcome";

import type { BroadcastHandler } from "./use-broadcast-handler";
import { useClearModal } from "./use-clear-modal";
import { useMessage } from "./use-message";

type TxMessageData = Parameters<ReturnType<typeof useMessage>["getMessage"]>[2];

interface TxFeedbackOptions {
  event: DexEventType;
  onSuccessClose: () => void;
}

export function useTxOutcomeFeedback(broadcast: BroadcastHandler, { event, onSuccessClose }: TxFeedbackOptions) {
  const { walletClient } = useWallet();
  const { getMessage } = useMessage();
  const clearModal = useClearModal();

  return () => {
    const { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected, openModal } =
      broadcast.beginBroadcast();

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
          setTimeout(() => {
            if (outcome.txHash) {
              broadcastSuccess(getMessage(event, "success", messageData, outcome.txHash), onSuccessClose);
            } else {
              broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, onSuccessClose);
            }
            openModal();
          }, 1000);
          break;
        case "rejected":
          broadcastRejected(getMessage(event, "error", messageData), clearModal);
          openModal();
          break;
        case "failed":
        case "error":
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT, clearModal);
          openModal();
          break;
      }
    }

    return { show, showPending };
  };
}
