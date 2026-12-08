import { useEffect, useRef } from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { AccountModel } from "@models/account/account-model";

import { hasWalletAccountChanged } from "./use-wallet.util";

/**
 * Adena only dispatches `changedAccount` / `changedNetwork` to the active tab,
 * so a background tab misses changes made elsewhere. Re-read the account when
 * the tab becomes visible again and resync if it no longer matches.
 */
export const useAdenaAccountResync = (
  walletClient: WalletClient | null,
  account: AccountModel | null,
  onAccountChanged: () => void,
) => {
  const walletClientRef = useRef(walletClient);
  const accountRef = useRef(account);
  const onAccountChangedRef = useRef(onAccountChanged);
  walletClientRef.current = walletClient;
  accountRef.current = account;
  onAccountChangedRef.current = onAccountChanged;

  useEffect(() => {
    if (!walletClient || walletClient.getWalletType() !== "ADENA") {
      return;
    }

    let disposed = false;
    let resynced = false;

    // A lookup only applies while its wallet client and account are still the active ones.
    const isOriginActive = (origin: AccountModel) => {
      const current = accountRef.current;
      return (
        !disposed &&
        walletClientRef.current === walletClient &&
        current !== null &&
        current.address === origin.address &&
        current.chainId === origin.chainId
      );
    };

    const makeCheck = (mismatch: (origin: AccountModel) => Promise<boolean>) => {
      let checking = false;
      let pending = false;
      return async (origin: AccountModel) => {
        if (checking) {
          pending = true;
          return;
        }
        checking = true;
        try {
          do {
            pending = false;
            let changed = false;
            try {
              changed = await mismatch(origin);
            } catch {
              // An unavailable lookup is not evidence of an identity change.
            }
            if (resynced || !isOriginActive(origin)) return;
            if (changed) {
              resynced = true;
              onAccountChangedRef.current();
              return;
            }
          } while (pending && document.visibilityState === "visible");
        } finally {
          checking = false;
        }
      };
    };

    const checkNetwork = makeCheck(async origin => {
      const chainId = await walletClient.getNetworkChainId?.();
      return !!chainId && chainId !== origin.chainId;
    });
    const checkWalletAccount = makeCheck(async origin => hasWalletAccountChanged(origin, await walletClient.getAccount()));
    const checkAccount = () => {
      const origin = accountRef.current;
      if (!origin || resynced || disposed || document.visibilityState !== "visible") return;
      void checkNetwork(origin);
      void checkWalletAccount(origin);
    };

    document.addEventListener("visibilitychange", checkAccount);
    window.addEventListener("focus", checkAccount);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", checkAccount);
      window.removeEventListener("focus", checkAccount);
    };
  }, [walletClient, account?.address, account?.chainId]);
};
