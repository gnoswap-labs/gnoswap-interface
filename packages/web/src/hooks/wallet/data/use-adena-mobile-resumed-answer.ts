import { useStore } from "jotai";
import { useEffect, useRef } from "react";

import { WalletErrorCode } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile, OUTCOME_UNKNOWN_CODES } from "@common/clients/wallet-client/adena-mobile";
import {
  readPendingBroadcasts,
  removePendingBroadcast,
} from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { BROADCAST_ERROR_VALUE, outcomeUnknownError } from "@common/errors/broadcast/broadcast-error";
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
    // There is one transaction modal, so each result waits until the user closes the one open before it, whether it shows
    // an earlier result or a transaction the user started since. The records of the transactions a result is about are
    // kept until it has been closed: after a reload before that, they are reported as possibly sent.
    type Result = { show: (broadcast: ReturnType<typeof beginBroadcast>) => void; records: string[] };
    const queue: Result[] = [];
    let current: Result | null = null;
    const finish = () => {
      current?.records.forEach(removePendingBroadcast);
      current = null;
    };
    const isModalOpen = () => store.get(CommonState.openedTransactionModal);
    const showNext = () => {
      if (current || isModalOpen()) return;
      const next = queue.shift();
      if (!next) return;
      current = next;
      try {
        next.show(begin.current());
      } catch (error) {
        console.error(error);
      }
      // An unknown-outcome warning keeps its records until the user dismisses it, not merely until it closes.
      const owned = store.get(CommonState.transactionModalData)?.pendingBroadcastIds ?? [];
      next.records = next.records.filter(record => !owned.includes(record));
      if (isModalOpen()) return;
      finish();
      showNext();
    };
    const present = (result: Result) => {
      queue.push(result);
      showNext();
    };
    const stopModal = store.sub(CommonState.openedTransactionModal, () => {
      if (isModalOpen()) return;
      // Closing clears the modal's data after this flag, so the next result waits until the close has finished.
      queueMicrotask(() => {
        if (isModalOpen()) return;
        finish();
        showNext();
      });
    });

    // Requests the SDK restored from before the reload, each with the record kept for it, if any. The SDK drops one that
    // ends without an answer (it expires, or the session ends) without telling the page, which no longer waits for it.
    const restored = new Map<string, string | undefined>();
    const settle = (id: string): string[] => {
      const record = restored.get(id);
      restored.delete(id);
      return record ? [record] : [];
    };
    const showUnknown = (records: string[]) =>
      present({ show: ({ broadcastError }) => broadcastError(outcomeUnknownError(...records)), records });

    // Registered before the session is restored, which is when the answers arrive.
    const stopAnswers = mobile.onResumedAnswer(({ request, response }) => {
      const records = settle(request.id);
      if (request.method !== "sign-and-broadcast") return;

      const hash = response.data?.hash;
      const isSent = response.status === "success" || response.error?.code === WalletErrorCode.TRANSACTION_PENDING;
      const code = response.error?.code;

      present({
        show: ({ broadcastSuccess, broadcastRejected, broadcastError }) => {
          if (isSent && typeof hash === "string" && hash) broadcastSuccess({ txHash: hash });
          else if (code === WalletErrorCode.USER_REJECTED) broadcastRejected();
          else if (code && OUTCOME_UNKNOWN_CODES.includes(code)) broadcastError(outcomeUnknownError(...records));
          else broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        },
        records,
      });
    });

    // Read before the SDK starts: it may drop a restored request at once, when the session has expired or the request
    // is past its recovery window.
    const pending = readPendingBroadcasts();
    mobile.start();
    const requests = mobile.getState().requests.filter(({ method }) => method === "sign-and-broadcast");
    requests.forEach(({ id }, index) => restored.set(id, pending[index]));
    if (pending.length > requests.length) showUnknown(pending.slice(requests.length));

    const stopState = mobile.subscribe(({ requests }) => {
      restored.forEach((_, id) => {
        if (requests.some(request => request.id === id)) return;
        // An answer is delivered right after the update that removes its request.
        queueMicrotask(() => {
          if (restored.has(id)) showUnknown(settle(id));
        });
      });
    });

    return () => {
      stopAnswers();
      stopState();
      stopModal();
      restored.clear();
      queue.length = 0;
      current = null;
    };
  }, [store]);
};
