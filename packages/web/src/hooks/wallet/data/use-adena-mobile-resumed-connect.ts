import { useStore } from "jotai";
import { useEffect, useRef } from "react";

import { getAdenaMobile, hasAdenaMobileSession } from "@common/clients/wallet-client/adena-mobile";
import { WalletState } from "@states/index";

/**
 * Finishes a connection whose page was reloaded while the user was in Adena. The wallet would otherwise show GnoSwap as
 * connected and GnoSwap would not.
 */
export const useAdenaMobileResumedConnect = (onConnected: () => void) => {
  const store = useStore();
  const callback = useRef(onConnected);
  callback.current = onConnected;

  useEffect(() => {
    const mobile = getAdenaMobile();
    mobile.start();
    if (mobile.getState().status !== "connecting") return;

    const unsubscribe = mobile.subscribe(({ status }) => {
      if (status === "connecting") return;

      unsubscribe();
      if (status === "connected" && hasAdenaMobileSession() && !store.get(WalletState.client)) callback.current();
    });
    return unsubscribe;
  }, [store]);
};
