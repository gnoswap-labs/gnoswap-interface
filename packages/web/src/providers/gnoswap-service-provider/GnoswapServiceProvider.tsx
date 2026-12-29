import axios from "axios";
import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { useAtom, useSetAtom } from "jotai";

import { NetworkClient } from "@common/clients/network-client";
import { AxiosClient } from "@common/clients/network-client/axios-client";
import { WebStorageClient } from "@common/clients/storage-client";
import { EventStore, TransactionEventStore } from "@common/modules/event-store";
import { NetworkData } from "@constants/chains.constant";
import { DEFAULT_CHAIN_ID, SUPPORT_CHAIN_IDS } from "@constants/environment.constant";
import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { RPC_REQUEST_TIMEOUT_MS } from "@common/clients/gno-provider/fallback-rpc-client";
import { RpcEndpointSelector } from "@common/clients/gno-provider/rpc-endpoint-selector";
import { AccountRepository, AccountRepositoryImpl } from "@repositories/account";
import { DashboardRepository, DashboardRepositoryImpl } from "@repositories/dashboard";
import { GovernanceRepository, GovernanceRepositoryImpl } from "@repositories/governance";
import { LaunchpadRepository, LaunchpadRepositoryImpl } from "@repositories/launchpad";
import { LeaderboardRepository, LeaderboardRepositoryImpl } from "@repositories/leaderboard";
import { NotificationRepository, NotificationRepositoryImpl } from "@repositories/notification";
import { OrderRepository, OrderRepositoryImpl } from "@repositories/order";
import { PoolRepository, PoolRepositoryImpl } from "@repositories/pool";
import { PortfolioRepository, PortfolioRepositoryImpl } from "@repositories/portfolio";
import { PositionRepository, PositionRepositoryImpl } from "@repositories/position";
import { StatusRepository, StatusRepositoryImpl } from "@repositories/status";
import { SwapRouterRepository, SwapRouterRepositoryImpl } from "@repositories/swap-router";
import { TokenRepository, TokenRepositoryImpl } from "@repositories/token";
import { WalletRepository, WalletRepositoryImpl } from "@repositories/wallet";
import {
  ACCOUNT_SESSION_INFO_KEY,
  GNOSWAP_SESSION_ID_KEY,
  GNOSWAP_WALLET_TYPE_KEY,
  GNOWSWAP_CONNECTED_KEY,
} from "@states/common";
import { CommonState, WalletState } from "@states/index";
import { SwapRepository } from "@repositories/swap/swap-repository";
import { SwapRepositoryImpl } from "@repositories/swap/swap-repository-impl";
import { TransactionService, TransactionServiceImpl } from "@services/transaction";
import { TransactionGasService, TransactionGasServiceImpl } from "@services/transaction-gas";
import { FaucetService, FaucetServiceImpl } from "@services/faucet";
import { FaucetRepositoryImpl } from "@repositories/faucet";
import RpcConnectionFailed from "./RpcConnectionFailed";

interface GnoswapContextProps {
  currentChainId: string;
  initialized: boolean;
  rpcProvider: GnoProvider | null;
  eventStore: EventStore<string[]>;
  gnoswapApiClient: NetworkClient | null;
  accountRepository: AccountRepository;
  poolRepository: PoolRepository;
  swapRepository: SwapRepository;
  swapRouterRepository: SwapRouterRepository;
  tokenRepository: TokenRepository;
  positionRepository: PositionRepository;
  portfolioRepository: PortfolioRepository;
  dashboardRepository: DashboardRepository;
  notificationRepository: NotificationRepository;
  walletRepository: WalletRepository;
  governanceRepository: GovernanceRepository;
  leaderboardRepository: LeaderboardRepository;
  statusRepository: StatusRepository;
  launchpadRepository: LaunchpadRepository;
  orderRepository: OrderRepository;
  localStorageClient: WebStorageClient;
  transactionService: TransactionService;
  transactionGasService: TransactionGasService;
  faucetService: FaucetService;
}

/** Clears what the removed social login left in the browser. */
const clearSocialWalletSession = () => {
  localStorage.removeItem("auth_store");
  if (sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY) !== "SOCIAL_WALLET") return;
  [ACCOUNT_SESSION_INFO_KEY, GNOWSWAP_CONNECTED_KEY, GNOSWAP_WALLET_TYPE_KEY].forEach(key =>
    sessionStorage.removeItem(key),
  );
};

const getSessionId = () => {
  const sessionId = sessionStorage.getItem(GNOSWAP_SESSION_ID_KEY);
  if (sessionId) {
    return sessionId;
  }
  return null;
};

const getAccountInfo = () => {
  const accountInfo = sessionStorage.getItem(ACCOUNT_SESSION_INFO_KEY);
  if (accountInfo) {
    return JSON.parse(accountInfo);
  }
  return null;
};

const getStatus = () => {
  const status = sessionStorage.getItem(GNOWSWAP_CONNECTED_KEY);
  if (status) {
    return status;
  }
  return null;
};

/** The set of clients that belong to one chain and are swapped as a unit. */
interface ChainClients {
  chainId: string;
  gnoswapApiClient: NetworkClient;
  routerApiClient: NetworkClient;
  rpcProvider: GnoProvider;
}

export const GnoswapContext = createContext<GnoswapContextProps | null>(null);

const GnoswapServiceProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [sessionId, setSessionId] = useAtom(CommonState.sessionId);
  const [walletAccount, setWalletAccount] = useAtom(WalletState.account);
  const setStatus = useSetAtom(WalletState.status);
  const [isSessionHydrated, setIsSessionHydrated] = useState(false);

  const [localStorageClient, setLocalStorageClient] = useState(WebStorageClient.createLocalStorageClient());

  const [sessionStorageClient, setSessionStorageClient] = useState(WebStorageClient.createSessionStorageClient());

  const [walletClient] = useAtom(WalletState.client);

  // API clients and the RPC provider are published together per chain so a chain
  // switch never pairs one chain's API with another chain's RPC node.
  const [chainClients, setChainClients] = useState<ChainClients | null>(null);
  const [failedChainId, setFailedChainId] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const currentChainId = SUPPORT_CHAIN_IDS.includes(walletAccount?.chainId || "")
    ? walletAccount?.chainId
    : DEFAULT_CHAIN_ID;

  const network = useMemo(
    () => NetworkData.find(info => info.chainId === currentChainId) || NetworkData[0],
    [currentChainId],
  );

  const gnoswapApiClient = chainClients?.gnoswapApiClient ?? null;
  const routerApiClient = chainClients?.routerApiClient ?? null;
  const rpcProvider = chainClients?.rpcProvider ?? null;

  const isConnectionFailed = failedChainId === network.chainId;
  const initialized = rpcProvider !== null && typeof window !== "undefined";
  const loadedProviders = isSessionHydrated && chainClients?.chainId === network.chainId && !isConnectionFailed;

  const retryConnection = useCallback(() => {
    setRetryCount(count => count + 1);
  }, []);

  useEffect(() => {
    clearSocialWalletSession();
    const sessionId = getSessionId();
    const accountInfo = getAccountInfo();
    const status = getStatus();
    setSessionId(sessionId || "");
    setWalletAccount(accountInfo);
    setStatus(status || "init");
    setIsSessionHydrated(true);
  }, []);

  useEffect(() => {
    if (window) {
      setLocalStorageClient(WebStorageClient.createLocalStorageClient());
      setSessionStorageClient(WebStorageClient.createSessionStorageClient());
    }
  }, [sessionId]);

  useEffect(() => {
    if (!isSessionHydrated) {
      return;
    }

    let stale = false;
    const isRetryingFailedChain = failedChainId === network.chainId;
    setIsConnecting(isRetryingFailedChain);

    const connectChain = async () => {
      try {
        const provider = await GnoProvider.create(network.rpcUrl || "", {
          fallbackRpcUrl: network.fallbackRpcUrl,
        });
        if (stale) {
          return;
        }

        const nextClients: ChainClients = {
          chainId: network.chainId,
          gnoswapApiClient: new AxiosClient(network.apiUrl),
          routerApiClient: new AxiosClient(network.routerUrl),
          rpcProvider: provider,
        };

        // Publish clients immediately on initial load / chain switch so children
        // mount without waiting on the RPC status() round trip. During a retry
        // from the error screen, wait for verifyConnection() to avoid flickering.
        if (!isRetryingFailedChain) {
          setChainClients(nextClients);
        }

        await provider.verifyConnection();
        if (stale) {
          return;
        }

        if (isRetryingFailedChain) {
          setChainClients(nextClients);
          setFailedChainId(null);
        }
      } catch (error) {
        console.error("Failed to connect to the RPC provider", error);
        if (!stale) {
          setFailedChainId(network.chainId);
        }
      } finally {
        if (!stale) setIsConnecting(false);
      }
    };

    connectChain();

    return () => {
      stale = true;
    };
    // failedChainId is read only to distinguish initial mount from a manual retry
    // triggered by retryCount; reacting to failedChainId changes would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSessionHydrated, network, retryCount]);

  const eventStore = useMemo(() => {
    // Polling for a transaction result fails over the same way the provider
    // does, so a node going down mid-transaction does not leave the receipt
    // pending forever. The timeout is what makes that possible: without one a
    // blackholed endpoint never rejects, and the selector only rotates once a
    // request fails.
    const endpoints = new RpcEndpointSelector(network.rpcUrl, network.fallbackRpcUrl);
    return new TransactionEventStore({
      get: path => endpoints.run(endpoint => axios.get(endpoint + path, { timeout: RPC_REQUEST_TIMEOUT_MS })),
    });
  }, [network]);

  const accountRepository = useMemo(() => {
    return new AccountRepositoryImpl(
      walletClient,
      gnoswapApiClient,
      localStorageClient,
      sessionStorageClient,
      rpcProvider,
    );
  }, [walletClient, gnoswapApiClient, localStorageClient, sessionStorageClient, rpcProvider]);

  const poolRepository = useMemo(() => {
    return new PoolRepositoryImpl(gnoswapApiClient, rpcProvider, walletClient);
  }, [gnoswapApiClient, rpcProvider, walletClient]);

  const swapRepository = useMemo(() => {
    return new SwapRepositoryImpl(gnoswapApiClient, walletClient);
  }, [gnoswapApiClient, walletClient]);

  const swapRouterRepository = useMemo(() => {
    return new SwapRouterRepositoryImpl(rpcProvider, walletClient, routerApiClient);
  }, [rpcProvider, walletClient, routerApiClient]);

  const tokenRepository = useMemo(() => {
    return new TokenRepositoryImpl(gnoswapApiClient, localStorageClient);
  }, [localStorageClient, gnoswapApiClient]);

  const positionRepository = useMemo(() => {
    return new PositionRepositoryImpl(gnoswapApiClient, rpcProvider, walletClient);
  }, [gnoswapApiClient, rpcProvider, walletClient]);

  const portfolioRepository = useMemo(() => {
    return new PortfolioRepositoryImpl(gnoswapApiClient);
  }, [gnoswapApiClient]);

  const dashboardRepository = useMemo(() => {
    return new DashboardRepositoryImpl(gnoswapApiClient, localStorageClient);
  }, [localStorageClient, gnoswapApiClient]);

  const notificationRepository = useMemo(() => {
    return new NotificationRepositoryImpl(gnoswapApiClient, localStorageClient);
  }, [localStorageClient, gnoswapApiClient]);

  const walletRepository = useMemo(() => {
    return new WalletRepositoryImpl(walletClient);
  }, [walletClient]);

  const governanceRepository = useMemo(() => {
    return new GovernanceRepositoryImpl(gnoswapApiClient, walletClient, rpcProvider);
  }, [gnoswapApiClient, walletClient, rpcProvider]);

  const leaderboardRepository = useMemo(() => {
    return new LeaderboardRepositoryImpl(gnoswapApiClient, walletClient);
  }, [gnoswapApiClient, walletClient]);

  const statusRepository = useMemo(() => {
    return new StatusRepositoryImpl(gnoswapApiClient);
  }, [gnoswapApiClient]);

  const launchpadRepository = useMemo(() => {
    return new LaunchpadRepositoryImpl(gnoswapApiClient, walletClient, rpcProvider);
  }, [gnoswapApiClient, walletClient, rpcProvider]);

  const orderRepository = useMemo(() => {
    return new OrderRepositoryImpl(gnoswapApiClient, walletClient, rpcProvider);
  }, [gnoswapApiClient, walletClient, rpcProvider]);

  const transactionService = useMemo(() => {
    return new TransactionServiceImpl(walletClient);
  }, [walletClient]);

  const transactionGasService = useMemo(() => {
    return new TransactionGasServiceImpl(rpcProvider, walletClient, transactionService);
  }, [rpcProvider, walletClient, transactionService]);

  const axiosInstance = axios.create({ timeout: 20_000 });

  const faucetRepository = useMemo(() => {
    return new FaucetRepositoryImpl(axiosInstance);
  }, [axiosInstance]);

  const faucetService = useMemo(() => {
    return new FaucetServiceImpl(faucetRepository);
  }, [faucetRepository]);

  useEffect(() => {
    if (window) {
      setLocalStorageClient(WebStorageClient.createLocalStorageClient());
      setSessionStorageClient(WebStorageClient.createSessionStorageClient());
    }
  }, []);

  return (
    <GnoswapContext.Provider
      value={{
        currentChainId: network.chainId,
        initialized,
        rpcProvider,
        eventStore,
        gnoswapApiClient,
        accountRepository,
        poolRepository,
        tokenRepository,
        swapRepository,
        swapRouterRepository,
        positionRepository,
        portfolioRepository,
        dashboardRepository,
        notificationRepository,
        walletRepository,
        governanceRepository,
        leaderboardRepository,
        statusRepository,
        launchpadRepository,
        orderRepository,
        localStorageClient,
        transactionService,
        transactionGasService,
        faucetService,
      }}
    >
      {loadedProviders ? (
        children
      ) : isConnectionFailed ? (
        <RpcConnectionFailed onRetry={retryConnection} isConnecting={isConnecting} />
      ) : null}
    </GnoswapContext.Provider>
  );
};

export default GnoswapServiceProvider;
