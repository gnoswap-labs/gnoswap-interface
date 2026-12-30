import { useStore } from "jotai";
import { useEffect, useRef } from "react";

import { WalletErrorCode } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile, OUTCOME_UNKNOWN_CODES } from "@common/clients/wallet-client/adena-mobile";
import {
  readPendingBroadcasts,
  removePendingBroadcast,
  writePendingBroadcasts,
} from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { CommonState } from "@states/index";

/**
 * Shows the result of a transaction whose page was reloaded while the user was in Adena, as phone browsers do to save
 * memory. Without this the user could think that it was never sent.
 */
export const useAdenaMobileResumedAnswer = () => {
  const store = useStore();
  const { beginBroadcast } = useBroadcastHandler();
  const begin = useRef(beginBroadcast);
  begin.current = beginBroadcast;

  useEffect(() => {
    const mobile = getAdenaMobile();
    // There is one result modal, so each result waits until the user closes the one before it.
    const queue: ((broadcast: ReturnType<typeof beginBroadcast>) => void)[] = [];
    let showing = false;
    const showNext = () => {
      const show = queue.shift();
      if (!show) return;
      show(begin.current());
      showing = store.get(CommonState.openedTransactionModal);
      if (!showing) showNext();
    };
    const present = (show: (typeof queue)[number]) => {
      queue.push(show);
      if (!showing) showNext();
    };
    const stopModal = store.sub(CommonState.openedTransactionModal, () => {
      if (!showing || store.get(CommonState.openedTransactionModal)) return;
      // Closing clears the modal's data after this flag, so the next result waits until the close has finished.
      queueMicrotask(() => {
        if (!showing || store.get(CommonState.openedTransactionModal)) return;
        showing = false;
        showNext();
      });
    });

    // Requests the SDK restored from before the reload, each with the record kept for it, if any. The SDK drops one that
    // ends without an answer (it expires, or the session ends) without telling the page, which no longer waits for it.
    const restored = new Map<string, string | undefined>();
    const settle = (id: string) => {
      const pending = restored.get(id);
      restored.delete(id);
      if (pending) removePendingBroadcast(pending);
    };
    const showUnknown = () => present(({ broadcastError }) => broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN));

    // Registered before the session is restored, which is when the answers arrive.
    const stopAnswers = mobile.onResumedAnswer(({ request, response }) => {
      settle(request.id);
      if (request.method !== "sign-and-broadcast") return;

      const hash = response.data?.hash;
      const isSent = response.status === "success" || response.error?.code === WalletErrorCode.TRANSACTION_PENDING;
      const code = response.error?.code;

      present(({ broadcastSuccess, broadcastRejected, broadcastError }) => {
        if (isSent && typeof hash === "string" && hash) broadcastSuccess({ txHash: hash });
        else if (code === WalletErrorCode.USER_REJECTED) broadcastRejected();
        else if (code && OUTCOME_UNKNOWN_CODES.includes(code)) broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
        else broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      });
    });

    // Read before the SDK starts: it may drop a restored request at once, when the session has expired or the request
    // is past its recovery window.
    const pending = readPendingBroadcasts();
    mobile.start();
    const requests = mobile.getState().requests.filter(({ method }) => method === "sign-and-broadcast");
    requests.forEach(({ id }, index) => restored.set(id, pending[index]));
    writePendingBroadcasts(pending.slice(0, requests.length));
    if (pending.length > requests.length) showUnknown();

    const stopState = mobile.subscribe(({ requests }) => {
      restored.forEach((_, id) => {
        if (requests.some(request => request.id === id)) return;
        // An answer is delivered right after the update that removes its request.
        queueMicrotask(() => {
          if (!restored.has(id)) return;
          settle(id);
          showUnknown();
        });
      });
    });

    return () => {
      stopAnswers();
      stopState();
      stopModal();
      restored.clear();
      queue.length = 0;
    };
  }, [store]);
};
