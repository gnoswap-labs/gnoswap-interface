import { useEffect } from "react";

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

  // Registered before the session is restored, which is when the answers arrive.
  useEffect(
    () =>
      getAdenaMobile().onResumedAnswer(({ request, response }) => {
        if (request.method !== "sign-and-broadcast") return;

        const { broadcastSuccess, broadcastRejected, broadcastError } = beginBroadcast();
        const hash = response.data?.hash;
        const isSent = response.status === "success" || response.error?.code === WalletErrorCode.TRANSACTION_PENDING;
        const code = response.error?.code;

        if (isSent && typeof hash === "string" && hash) broadcastSuccess({ txHash: hash });
        else if (code === WalletErrorCode.USER_REJECTED) broadcastRejected();
        else if (code && OUTCOME_UNKNOWN_CODES.includes(code)) broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
        else broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      }),
    [beginBroadcast],
  );
};
