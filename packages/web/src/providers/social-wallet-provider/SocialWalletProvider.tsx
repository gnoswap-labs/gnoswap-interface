import React, { useCallback } from "react";

import { SocialWalletLoginType } from "./types";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useAtom, useStore } from "jotai";
import { CommonState, WalletState } from "@states/index";
import { SocialWalletClient } from "@common/clients/wallet-client/social/social-wallet-client";
import {
  ACCOUNT_SESSION_INFO_KEY,
  GNOSWAP_SOCIAL_LOGIN_TYPE_KEY,
  GNOSWAP_WALLET_TYPE_KEY,
  SOCIAL_WALLET_MODAL_SHOWN_IN_SESSION,
} from "@states/common";
import { SocialLoginType } from "src/types/wallet.types";
import { IS_SOCIAL_LOGIN_DISABLED } from "@constants/common.constant";
import { useConnectedSocialWalletModal } from "@hooks/wallet/ui/use-connected-social-wallet-modal";
// import { useConnectWalletErrorModal } from "@hooks/wallet/ui/use-connect-wallet-error-modal";

interface SocialWalletContextType {
  connectingState: "initial" | "loading" | "error" | "done" | "";
  connect: (type: SocialWalletLoginType, email?: string) => Promise<void>;
  disconnect: () => Promise<void>;
  error: string | null;
  connectSocialWalletClient: (loginType: SocialLoginType, email?: string) => Promise<void>;
}

const CONNECT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

export const SocialWalletContext = React.createContext<SocialWalletContextType | null>(null);

export const SocialWalletProvider = ({ children }: { children: React.ReactNode }) => {
  const { accountRepository } = useGnoswapContext();
  const [connectingState, setConnectingState] = React.useState<"initial" | "loading" | "error" | "done" | "">(
    "initial",
  );
  const [sessionId] = useAtom(CommonState.sessionId);
  const [error, setError] = React.useState<string | null>(null);
  const [walletClient, setWalletClient] = useAtom(WalletState.client);
  const [, setWalletAccount] = useAtom(WalletState.account);
  const store = useStore();

  const { openModal: openConnectedModal } = useConnectedSocialWalletModal();
  // const { openModal: openConnectErrorModal } = useConnectWalletErrorModal();

  const resetSocialWalletState = () => {
    setWalletClient(null);
    setWalletAccount(null);
    accountRepository.setConnectedWallet(false);

    sessionStorage.removeItem(GNOSWAP_WALLET_TYPE_KEY);
    sessionStorage.removeItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY);
    sessionStorage.removeItem(ACCOUNT_SESSION_INFO_KEY);
    sessionStorage.removeItem(SOCIAL_WALLET_MODAL_SHOWN_IN_SESSION);
  };

  const resetConnectingState = (delay = 1000) => {
    setTimeout(() => {
      setConnectingState("initial");
    }, delay);
  };

  const connectSocialWalletClient = useCallback(
    async (loginType: SocialLoginType, email?: string) => {
      if (IS_SOCIAL_LOGIN_DISABLED) {
        resetSocialWalletState();
        return;
      }
      if (connectingState !== "initial") {
        setConnectingState("loading");
      }
      const previousClient = store.get(WalletState.client);
      const previousSessionId = store.get(CommonState.sessionId);
      const socialWallet = await SocialWalletClient.createSocialWalletClient(loginType, email);
      // A selection or session change makes this asynchronous restore obsolete.
      if (
        store.get(WalletState.client) !== previousClient ||
        store.get(CommonState.sessionId) !== previousSessionId ||
        sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY) !== "SOCIAL_WALLET" ||
        sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY) !== loginType
      ) {
        return;
      }
      if (socialWallet !== null) {
        sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
        sessionStorage.setItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY, loginType);
        socialWallet.initSocialWallet(loginType, email);
      }
      setWalletClient(socialWallet);
    },
    [sessionId, connectingState, store],
  );

  const connect = async (loginType: SocialWalletLoginType, email?: string) => {
    if (IS_SOCIAL_LOGIN_DISABLED) return;
    let timeoutId: NodeJS.Timeout;
    if (connectingState === "loading") return;

    const connectProcess = async () => {
      try {
        setConnectingState("loading");
        setError(null);

        const socialWalletClient = await SocialWalletClient.createSocialWalletClient(loginType, email);
        if (!socialWalletClient) {
          throw new Error("Failed to create social wallet client");
        }

        accountRepository.setWalletClient(socialWalletClient);

        const established = await accountRepository.addEstablishedSite().catch(() => null);
        if (!established || established.code === 4000) {
          throw new Error("Failed to established site");
        }

        if (established.code === 0 || established.code === 4001) {
          const account = await accountRepository.getAccount();
          if (!account) {
            throw new Error("Failed to get account");
          }

          setWalletClient(socialWalletClient);
          setWalletAccount(account);
          accountRepository.setConnectedWallet(true);

          sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
          sessionStorage.setItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY, loginType);
          sessionStorage.setItem(ACCOUNT_SESSION_INFO_KEY, JSON.stringify(account));

          setConnectingState("done");

          openConnectedModal();

          resetConnectingState();
        } else {
          accountRepository.setConnectedWallet(false);
          setConnectingState("error");
          resetConnectingState();
        }
      } catch (err) {
        clearTimeout(timeoutId);
        setConnectingState("error");
        setError(err instanceof Error ? err.message : "Failed to connect Social Wallet");
      }
    };

    try {
      timeoutId = setTimeout(() => {
        setConnectingState("error");
        setError("Connection timeout after 5 minutes");
      }, CONNECT_TIMEOUT_MS);

      await connectProcess();
      clearTimeout(timeoutId);
    } catch (err) {
      setConnectingState("error");
      setError(err instanceof Error ? err.message : "Failed to connect Social Wallet");
    }
  };

  const disconnect = async () => {
    try {
      if (walletClient) {
        await walletClient.disconnect();
        resetSocialWalletState();
      }
    } catch {}
  };

  return (
    <SocialWalletContext.Provider value={{ connect, connectSocialWalletClient, connectingState, disconnect, error }}>
      {children}
    </SocialWalletContext.Provider>
  );
};
