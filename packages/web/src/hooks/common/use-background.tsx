import { useEffect, useState } from "react";
import { useAtom } from "jotai";

import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useAdenaAccountResync } from "@hooks/wallet/data/use-adena-account-resync";
import { useAdenaMobileResumedConnect } from "@hooks/wallet/data/use-adena-mobile-resumed-connect";
import { useAdenaMobileResumedAnswer } from "@hooks/wallet/data/use-adena-mobile-resumed-answer";
import { useAdenaMobileSession } from "@hooks/wallet/data/use-adena-mobile-session";
import { CommonState, EarnState, LaunchpadState, WalletState } from "@states/index";
import { useTokenData } from "@hooks/token/data/use-token-data";
import useRouter from "@hooks/common/use-custom-router";
import useScrollData from "./use-scroll-data";
import { useLoading } from "./use-loading";
import { GNOSWAP_WALLET_TYPE_KEY } from "@states/common";
import { isAdenaWalletType, WalletType } from "src/types/wallet.types";

export const useBackground = () => {
  const router = useRouter();
  const {
    account,
    initSession,
    connectAccount: connectAdenaAccount,
    updateWalletEvents,
    resyncAdenaAccount,
    connectAdenaMobileClient,
    disconnectWallet,
  } = useWallet();
  const [walletClient] = useAtom(WalletState.client);
  const [sessionId] = useAtom(CommonState.sessionId);
  const [isViewMorePositions, setIsViewMorePositions] = useAtom(EarnState.isViewMorePositions);
  const [isViewMoreActiveProjects, setIsViewMoreActiveProjects] = useAtom(LaunchpadState.isViewMoreActiveProjects);
  const { updateBalances, refetchSwapExtensionBalances } = useTokenData(true);
  const { scrollTo, getScrollHeight } = useScrollData();
  const { isLoadingTokens, isLoadingLaunchpadProjectList } = useLoading();
  const [memorizedPath, setMemorizedPath] = useState<string | null>(null);

  useEffect(() => {
    if (memorizedPath === null) {
      return;
    }
    if (isLoadingTokens) {
      if (["/launchpad"].includes(router.pathname)) {
        switch (router.pathname) {
          case "/launchpad":
            scrollTo(getScrollHeight(router.pathname));
            setMemorizedPath(null);
            break;
        }
      }

      return;
    }
    if (["/", "/earn"].includes(router.pathname)) {
      switch (router.pathname) {
        case "/":
          scrollTo(getScrollHeight(router.pathname));
          setMemorizedPath(null);
          break;
        case "/earn":
          scrollTo(getScrollHeight(router.pathname));
          setMemorizedPath(null);
          break;
        case "/earn/[pool-path]":
          scrollTo(getScrollHeight(router.pathname));
          setMemorizedPath(null);
          break;
        default:
          break;
      }
    }
  }, [isLoadingTokens, isLoadingLaunchpadProjectList, memorizedPath, router.pathname]);

  useEffect(() => {
    if (!router.pathname.startsWith("/earn") && isViewMorePositions) {
      setIsViewMorePositions(false);
    }
    if (!router.pathname.startsWith("/launchpad") && isViewMoreActiveProjects) {
      setIsViewMoreActiveProjects(false);
    }
  }, [router.pathname]);

  const onPopPage = (): void => {
    if (["/earn/add", "/earn/pool", "/token", "/launchpad/project"].includes(router.pathname)) {
      setMemorizedPath(router.pathname);
    } else {
      setMemorizedPath(null);
    }
  };

  useEffect(() => {
    window.addEventListener("popstate", onPopPage);
    return () => window.removeEventListener("popstate", onPopPage);
  }, [router.pathname]);

  function isAdenaWallet(type: WalletType | null): boolean {
    return type === "ADENA" && typeof window !== "undefined" && !!window.adena?.version;
  }

  function parseWalletType(raw: string | null): WalletType | null {
    return raw === "ADENA" || raw === "ADENA_MOBILE" ? raw : null;
  }

  /**
   *
   * Purpose:
   * Maintains wallet connection even after browser refresh
   * Only runs when there's no active wallet connection
   *
   * Initializes wallet by checking session storage and retrying if necessary
   *
   * This useEffect handles wallet initialization by checking saved wallet type in session
   * and attempts to initialize appropriate wallet with retry mechanism.
   *
   * @dependency walletClient - Stops initialization if wallet client exists
   * @dependency sessionId - Required for initialization check
   * @dependency initSession - Callback to initialize wallet session
   */
  useEffect(() => {
    if (walletClient) return;

    const MAX_RETRY = 1;
    const RETRY_INTERVAL = 1000;

    const initWalletBySession = async () => {
      const savedWalletType = parseWalletType(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY));

      if (savedWalletType === "ADENA_MOBILE" || isAdenaWallet(savedWalletType)) {
        initSession();
      }
    };

    let count = 0;
    const retryInterval = setInterval(() => {
      initWalletBySession();

      const shouldClearInterval = count >= MAX_RETRY || walletClient || !sessionId;
      if (shouldClearInterval) {
        clearInterval(retryInterval);
      }
      count++;
    }, RETRY_INTERVAL);

    return () => clearInterval(retryInterval);
  }, [walletClient]);

  /**
   *
   * Run when the wallet client changes or the account changes
   * Perform appropriate connection handling based on wallet type
   * Update wallet event listeners
   *
   * @dependency walletClient?.getWalletType() - When the wallet type changes
   * @dependency String(account) - When the account changes
   *
   */
  useEffect(() => {
    if (!walletClient) return;

    const handleWalletConnection = async () => {
      const walletType = walletClient.getWalletType();

      if (isAdenaWalletType(walletType)) {
        await connectAdenaAccount();
      }
    };

    handleWalletConnection();
    updateWalletEvents(walletClient);
  }, [walletClient]);

  useAdenaAccountResync(walletClient, account, resyncAdenaAccount);

  // In this order: the answers arrive once the connection is restored.
  useAdenaMobileResumedAnswer();
  useAdenaMobileResumedConnect(connectAdenaMobileClient);

  useAdenaMobileSession(walletClient, connectAdenaMobileClient, disconnectWallet);

  useEffect(() => {
    if (account?.address && account?.chainId) {
      refetchSwapExtensionBalances();
      updateBalances();
    }
  }, [account]);
};
