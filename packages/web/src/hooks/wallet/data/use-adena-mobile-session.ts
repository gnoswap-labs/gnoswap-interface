import { useEffect, useRef } from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";

/**
 * Follows the Adena Mobile session while it is the connected wallet: it ends when it expires or is disconnected in the
 * wallet or in another tab, and another tab can replace it with another account.
 */
export const useAdenaMobileSession = (
  walletClient: WalletClient | null,
  onReplaced: () => void,
  onEnded: () => void,
) => {
  const callbacks = useRef({ onReplaced, onEnded });
  callbacks.current = { onReplaced, onEnded };

  useEffect(() => {
    if (walletClient?.getWalletType() !== "ADENA_MOBILE") return;

    const mobile = getAdenaMobile();
    const connected = mobile.getState().account;
    let handled = false;
    const check = () => {
      const { account } = mobile.getState();
      if (handled || (account && account.address === connected?.address && account.chainId === connected.chainId)) return;

      handled = true;
      if (account) callbacks.current.onReplaced();
      else callbacks.current.onEnded();
    };

    check();
    return mobile.subscribe(check);
  }, [walletClient]);
};
