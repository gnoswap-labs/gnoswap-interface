import { useCallback, useSyncExternalStore } from "react";

import type { MobileState } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";

/** State of the Adena Mobile connection, or null on the server. */
export const useAdenaMobileState = (): MobileState | null => {
  const subscribe = useCallback((listener: () => void) => getAdenaMobile().subscribe(listener), []);

  return useSyncExternalStore(subscribe, () => getAdenaMobile().getState(), () => null);
};
