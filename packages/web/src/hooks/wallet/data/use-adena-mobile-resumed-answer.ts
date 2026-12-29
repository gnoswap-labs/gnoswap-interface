import { useEffect, useRef } from "react";

import { WalletErrorCode } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile, OUTCOME_UNKNOWN_CODES } from "@common/clients/wallet-client/adena-mobile";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";

/**
 * Shows the result of a transaction whose page was reloaded while the user was in Adena, as phone browsers do to save
 * memory. Without this the user could think that it was never sent.
 */
export const useAdenaMobileResumedAnswer = () => {
  const { beginBroadcast } = useBroadcastHandler();
  const begin = useRef(beginBroadcast);
  begin.current = beginBroadcast;

  useEffect(() => {
    const mobile = getAdenaMobile();
    // Requests restored from before the reload. The SDK drops one that ends without an answer (it expires, or the
    // session ends) without telling the page, which no longer waits for it.
    const restored = new Set<string>();

    // Registered before the session is restored, which is when the answers arrive.
    const stopAnswers = mobile.onResumedAnswer(({ request, response }) => {
      restored.delete(request.id);
      if (request.method !== "sign-and-broadcast") return;

      const { broadcastSuccess, broadcastRejected, broadcastError } = begin.current();
      const hash = response.data?.hash;
      const isSent = response.status === "success" || response.error?.code === WalletErrorCode.TRANSACTION_PENDING;
      const code = response.error?.code;

      if (isSent && typeof hash === "string" && hash) broadcastSuccess({ txHash: hash });
      else if (code === WalletErrorCode.USER_REJECTED) broadcastRejected();
      else if (code && OUTCOME_UNKNOWN_CODES.includes(code)) broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
      else broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
    });

    mobile.start();
    mobile
      .getState()
      .requests.filter(({ method }) => method === "sign-and-broadcast")
      .forEach(({ id }) => restored.add(id));

    const stopState = mobile.subscribe(({ requests }) => {
      restored.forEach(id => {
        if (requests.some(request => request.id === id)) return;
        // An answer is delivered right after the update that removes its request.
        queueMicrotask(() => {
          if (restored.delete(id)) begin.current().broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
        });
      });
    });

    return () => {
      stopAnswers();
      stopState();
      restored.clear();
    };
  }, []);
};
