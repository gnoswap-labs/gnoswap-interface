import { WalletClient } from "@common/clients/wallet-client";
import { AdenaClient } from "@common/clients/wallet-client/adena";
import { AdenaMobileClient, hasAdenaMobileSession } from "@common/clients/wallet-client/adena-mobile";
import { NetworkData } from "@constants/chains.constant";
import { DEFAULT_CHAIN_ID, SUPPORT_CHAIN_IDS } from "@constants/environment.constant";
import { AUTH_STORE_KEY } from "@hooks/common/use-auto-disconnect";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useSocialWalletContext } from "@hooks/common/use-social-wallet-context";
import { AdenaError } from "@common/errors/adena";
import { AccountMapper } from "@models/account/mapper/account-mapper";
import { useGetTokenBalancesFromChain } from "@query/address";
import { QUERY_KEY } from "@query/query-keys";
import {
  ACCOUNT_SESSION_INFO_KEY,
  ADENA_SDK_CONNECTION_STATE_KEY,
  GNOSWAP_SESSION_ID_KEY,
  GNOSWAP_SOCIAL_LOGIN_TYPE_KEY,
  GNOSWAP_WALLET_TYPE_KEY,
  GNOWSWAP_CONNECTED_KEY,
} from "@states/common";
import { CommonState, WalletState } from "@states/index";
import { useQueryClient } from "@tanstack/react-query";
import { useAtom, useStore } from "jotai";
import { useCallback, useEffect, useMemo } from "react";
import { AdenaSdkConnectionState, SocialLoginType, WalletType } from "src/types/wallet.types";
import * as uuid from "uuid";
import { isWalletLockedError, isWalletLockedResponse } from "./use-wallet.util";

const GNOT_BALANCE_REFETCH_INTERVAL = 5_000;
const defaultGnoswapMemo = "Executed through gnoswap.io";
let connectingAdenaAccount: { generation: number; client: WalletClient | null } | null = null;
let adenaConnectionGeneration = 0;
let pendingAdenaClient: WalletClient | null = null;

// Both the app RPC and the token API are configured for this deployment's chain.
const isAppChain = (chainId: string) =>
  SUPPORT_CHAIN_IDS.includes(chainId) && (!DEFAULT_CHAIN_ID || chainId === DEFAULT_CHAIN_ID);

export const useWallet = () => {
  const { accountRepository } = useGnoswapContext();
  const { disconnect } = useSocialWalletContext();

  const [sessionId, setSessionId] = useAtom(CommonState.sessionId);
  const [walletClient, setWalletClient] = useAtom(WalletState.client);
  const [walletAccount, setWalletAccount] = useAtom(WalletState.account);
  const [, setNetwork] = useAtom(CommonState.network);
  const [loadingConnect, setLoadingConnect] = useAtom(WalletState.loadingConnect);
  const { connectSocialWalletClient } = useSocialWalletContext();
  const queryClient = useQueryClient();
  const store = useStore();

  const connected = useMemo(() => {
    return walletAccount !== null && walletAccount.address.length > 0;
  }, [walletAccount]);

  const wallet = useMemo(() => {
    if (!connected) {
      return null;
    }
    return walletClient;
  }, [connected, walletClient]);

  const walletType = useMemo(() => {
    if (!walletClient) return { type: null, socialType: null };

    const currentWalletType = walletClient.getWalletType();
    return {
      type: currentWalletType,
      socialType: currentWalletType === "SOCIAL_WALLET" ? walletClient.getLoginType?.() ?? null : null,
    };
  }, [walletClient]);

  const currentChainId = useMemo(() => {
    if (!walletAccount) {
      return DEFAULT_CHAIN_ID;
    }

    return walletAccount.chainId;
  }, [walletAccount]);

  const availNetwork = useMemo(() => {
    if (!walletAccount) {
      return true;
    }

    return isAppChain(walletAccount.chainId);
  }, [walletAccount]);

  const isSwitchNetwork = useMemo(() => {
    if (!walletAccount) {
      return true;
    }

    return !availNetwork;
  }, [availNetwork, walletAccount]);

  const {
    data: balance,
    isLoading: isLoadingBalance,
    isInitialLoading: isInitialLoadingGnotBalance,
    isStale: isBalanceStale,
    refetch,
  } = useGetTokenBalancesFromChain(currentChainId, walletAccount?.address, "ugnot", {
    enabled: !!walletAccount?.address && availNetwork,
    refetchInterval: GNOT_BALANCE_REFETCH_INTERVAL,
    refetchOnMount: true,
    keepPreviousData: false,
  });

  useEffect(() => {
    if (walletClient) {
      updateWalletEvents(walletClient);
    }
  }, [walletClient]);

  useEffect(() => {
    if (walletAccount) {
      const network = NetworkData.find(network => network.chainId === walletAccount.chainId);
      if (network) {
        setNetwork(network);
      }
    }
  }, [setNetwork, walletAccount]);

  const disconnectWallet = useCallback(async () => {
    adenaConnectionGeneration++;
    pendingAdenaClient = null;
    const client = store.get(WalletState.client);
    if (client?.getWalletType() === "ADENA_MOBILE") {
      // Ends the session in the wallet as well; an unreachable relay must not keep the user connected here.
      void client.disconnect().catch(console.error);
    }
    setWalletClient(null);
    setWalletAccount(null);
    setSessionId("");
    sessionStorage.removeItem(GNOSWAP_SESSION_ID_KEY);
    sessionStorage.removeItem(ACCOUNT_SESSION_INFO_KEY);
    sessionStorage.removeItem(GNOWSWAP_CONNECTED_KEY);
    sessionStorage.removeItem(GNOSWAP_WALLET_TYPE_KEY);
    sessionStorage.removeItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY);
    resetWeb3authSession();
    accountRepository.setConnectedWallet(false);
    setLoadingConnect("initial");
    await disconnect();
  }, [accountRepository, store]);

  async function initSession() {
    try {
      const savedAccount = sessionStorage.getItem(ACCOUNT_SESSION_INFO_KEY);
      const savedWalletType = sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY);
      const savedSocialLoginType = sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY);

      if (!savedWalletType) return;

      // Saved before the first account lookup ends, so a reload during it leaves no saved account.
      if (savedWalletType === "ADENA_MOBILE") {
        if (hasAdenaMobileSession()) {
          connectAdenaMobileClient();
        } else {
          await disconnectWallet();
        }
        return;
      }

      if (!savedAccount) return;

      if (savedWalletType === "SOCIAL_WALLET" && savedSocialLoginType) {
        await connectSocialWalletClient(savedSocialLoginType as SocialLoginType);
        return;
      }

      if (savedWalletType === "ADENA") {
        connectAdenaClient();

        const adena = AdenaClient.createAdenaClient(defaultGnoswapMemo);
        const data = await adena?.getAccount();
        if (data?.status === "failure" && data.type !== "WALLET_LOCKED") {
          disconnectWallet();
          return;
        }
      }
    } catch (err) {
      console.log(err);
    }
  }

  const clearAdenaBalances = () => {
    setWalletAccount(null);
    queryClient.removeQueries({
      predicate: ({ queryKey: [key] }) =>
        key === QUERY_KEY.accountGnotTokenBalance ||
        key === QUERY_KEY.tokenBalancesByAddress ||
        key === QUERY_KEY.swapExtensionBalance,
    });
  };

  const switchNetwork = async (targetWalletClient?: WalletClient | null) => {
    const generation = adenaConnectionGeneration;
    const originClient = store.get(WalletState.client);
    const isCurrent = () => generation === adenaConnectionGeneration && store.get(WalletState.client) === originClient;
    try {
      setLoadingConnect("loading");
      const adena = targetWalletClient ?? AdenaClient.createAdenaClient(defaultGnoswapMemo);
      if (!adena) {
        setLoadingConnect("error");
        return;
      }

      // The wallet can leave the app on a different network while its switch
      // prompt is open. Do not leave the previous identity usable in that window.
      if (store.get(WalletState.account)) clearAdenaBalances();
      const res = await adena?.switchNetwork(DEFAULT_CHAIN_ID);
      if (!isCurrent()) return;

      if (res.code === 0) {
        const accountResponse = await adena.getAccount();
        if (!isCurrent()) return;
        AdenaError.validate(accountResponse);
        const account = AccountMapper.fromResponse(accountResponse);
        if (!isAppChain(account.chainId)) {
          setLoadingConnect("error");
          return;
        }
        sessionStorage.setItem(ACCOUNT_SESSION_INFO_KEY, JSON.stringify(account));
        sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, adena.getWalletType());
        setWalletAccount(account);
        accountRepository.setConnectedWallet(true);
      }
      setLoadingConnect("done");
    } catch {
      if (!isCurrent()) return;
      const currentWalletType = sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY);
      const savedSocialLoginType = sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY);

      // initialize Adena-client or Social-wallet-client
      if (currentWalletType === "SOCIAL_WALLET" && savedSocialLoginType) {
        await connectSocialWalletClient(savedSocialLoginType as SocialLoginType);
      } else if (walletType.type === "ADENA") {
        connectAdenaClient();
      }
    }
  };

  const connectAdenaClient = useCallback(() => {
    if (loadingConnect !== "initial") {
      setLoadingConnect("loading");
    }

    const adena = AdenaClient.createAdenaClient(defaultGnoswapMemo);
    if (adena !== null) {
      sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA");
      adena.initAdena();
    } else {
      window.open("https://adena.app/", "", "noopener,noreferrer");
    }
    setWalletClient(adena);
    return adena;
  }, [sessionId, loadingConnect]);

  /** Uses the Adena Mobile session, which must exist; useBackground then loads its account. */
  const connectAdenaMobileClient = useCallback(() => {
    adenaConnectionGeneration++;
    clearAdenaBalances();
    setLoadingConnect("loading");
    sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA_MOBILE");
    setWalletClient(new AdenaMobileClient(defaultGnoswapMemo));
  }, [setLoadingConnect, setWalletClient]);

  const connectAccount = async (targetWalletClient?: WalletClient | null) => {
    const generation = adenaConnectionGeneration;
    const currentWalletClient = targetWalletClient ?? walletClient;
    if (connectingAdenaAccount) {
      if (
        currentWalletClient &&
        store.get(WalletState.client) === currentWalletClient &&
        (connectingAdenaAccount.generation !== generation || connectingAdenaAccount.client !== currentWalletClient)
      ) {
        pendingAdenaClient = currentWalletClient;
      }
      return;
    }

    connectingAdenaAccount = { generation, client: currentWalletClient };
    const isCurrent = () =>
      generation === adenaConnectionGeneration && store.get(WalletState.client) === currentWalletClient;

    try {
      setLoadingConnect("loading");

      if (currentWalletClient === null) {
        const adena = AdenaClient.createAdenaClient(defaultGnoswapMemo);
        setWalletClient(adena);
        setLoadingConnect("initial");
        return;
      }

      const established = await currentWalletClient.addEstablishedSite("Gnoswap");
      if (!isCurrent()) return;

      if (isWalletLockedResponse(established)) {
        setLoadingConnect("initial");
        return;
      }
      if (established.code === 4000) {
        setLoadingConnect("initial");
        return;
      }

      if (established.code === 0 || established.code === 4001) {
        const chainId = await currentWalletClient.getNetworkChainId?.().catch(() => null);
        if (!isCurrent()) return;
        if (chainId && !isAppChain(chainId)) {
          await switchNetwork(currentWalletClient);
          return;
        }
        const accountResponse = await currentWalletClient.getAccount();
        if (!isCurrent()) return;
        AdenaError.validate(accountResponse);
        const account = AccountMapper.fromResponse(accountResponse);
        if (!isAppChain(account.chainId)) {
          await switchNetwork(currentWalletClient);
          return;
        }
        sessionStorage.setItem(ACCOUNT_SESSION_INFO_KEY, JSON.stringify(account));
        sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, currentWalletClient.getWalletType());
        setWalletAccount(account);
        accountRepository.setConnectedWallet(true);
        setLoadingConnect("done");
      } else {
        accountRepository.setConnectedWallet(false);
        setLoadingConnect("error");
      }
    } catch (error) {
      if (!isCurrent()) return;
      if (isWalletLockedError(error)) {
        setLoadingConnect("initial");
        return;
      }

      setLoadingConnect("error");
      console.error(error);
    } finally {
      connectingAdenaAccount = null;
      const pendingClient = pendingAdenaClient;
      pendingAdenaClient = null;
      if (pendingClient && store.get(WalletState.client) === pendingClient) void connectAccount(pendingClient);
    }
  };

  const resyncAdenaAccount = () => {
    adenaConnectionGeneration++;
    clearAdenaBalances();
    const client = connectAdenaClient();
    if (connectingAdenaAccount) pendingAdenaClient = client;
  };

  function updateWalletEvents(walletClient: WalletClient | null) {
    if (!walletClient) {
      return;
    }
    const resyncIfActive = () => {
      if (store.get(WalletState.client) === walletClient) resyncAdenaAccount();
    };
    try {
      walletClient.addEventChangedAccount(resyncIfActive);
      walletClient.addEventChangedNetwork(resyncIfActive);
    } catch {}
  }

  useEffect(() => {
    if (!sessionId) {
      const sessionId = uuid.v4();
      setSessionId(sessionId);
      sessionStorage.setItem(GNOSWAP_SESSION_ID_KEY, sessionId);
    }
  }, [walletClient]);

  /**
   * Clears the Web3Auth session unless the adena SDK connection state is "2",
   * or when forced by passing `force=true`.
   *
   * @param force - If true, always clear the session regardless of connection state.
   */
  const resetWeb3authSession = (forceReset: boolean = false) => {
    if (!forceReset) {
      const storedWalletType = sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY);
      const storedConnectionState = sessionStorage.getItem(ADENA_SDK_CONNECTION_STATE_KEY);

      const walletType = storedWalletType === "ADENA" || "SOCIAL_WALLET" ? (storedWalletType as WalletType) : null;
      const adenaSDKconnectionState =
        storedConnectionState !== null ? (Number(storedConnectionState) as AdenaSdkConnectionState) : null;
      if (walletType !== "SOCIAL_WALLET" || adenaSDKconnectionState === AdenaSdkConnectionState.CONNECTED) return;
    }

    localStorage.removeItem(AUTH_STORE_KEY);
  };

  return {
    wallet,
    walletType,
    account: walletAccount,
    connected,
    availNetwork,
    currentChainId,
    connectAccount,
    initSession,
    connectAdenaClient,
    connectAdenaMobileClient,
    updateWalletEvents,
    resyncAdenaAccount,
    disconnectWallet,
    switchNetwork,
    isSwitchNetwork,
    loadingConnect,
    walletClient,
    setLoadingConnect,
    resetWeb3authSession,
    gnotBalanceRaw: availNetwork ? balance : undefined,
    isLoadingGnotBalance: isLoadingBalance || isBalanceStale,
    isInitialLoadingGnotBalance,
    refetchGnotBalance: refetch,
  };
};
