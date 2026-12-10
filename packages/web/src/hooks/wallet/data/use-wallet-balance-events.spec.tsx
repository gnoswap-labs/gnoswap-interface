import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { WalletClient } from "@common/clients/wallet-client";
import { SUPPORT_CHAIN_IDS } from "@constants/environment.constant";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { AccountModel } from "@models/account/account-model";
import { QUERY_KEY } from "@query/query-keys";
import { WalletState } from "@states/index";
import { createDeferred } from "@test/deferred";
import { useAdenaAccountResync } from "./use-adena-account-resync";
import { useWallet } from "./use-wallet";

const getBalanceByKey = jest.fn();
const walletClient = {
  getWalletType: () => "ADENA",
  addEventChangedAccount: jest.fn(),
  addEventChangedNetwork: jest.fn(),
  addEstablishedSite: jest.fn(),
  getAccount: jest.fn(),
  switchNetwork: jest.fn(),
  initAdena: jest.fn(),
} as unknown as WalletClient & {
  addEventChangedAccount: jest.Mock;
  addEventChangedNetwork: jest.Mock;
  addEstablishedSite: jest.Mock;
  getAccount: jest.Mock;
  switchNetwork: jest.Mock;
};
const mockCreateAdenaClient = jest.fn(() => walletClient);
const mockNativeTokenQuery = { data: { tokens: [GNOT_TOKEN] }, isFetched: true, isLoading: false };
const mockGrc20BalancesQuery = { data: { data: [] }, isLoading: false, refetch: jest.fn() };
const mockSwapExtensionBalancesQuery = { data: {}, errors: {}, loading: {}, refetch: jest.fn() };

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ accountRepository: { getBalanceByKey, setConnectedWallet: jest.fn() } }),
}));
jest.mock("@hooks/common/use-social-wallet-context", () => ({
  useSocialWalletContext: () => ({ disconnect: jest.fn(), connectSocialWalletClient: jest.fn() }),
}));
jest.mock("@common/clients/wallet-client/adena", () => ({
  AdenaClient: { createAdenaClient: () => mockCreateAdenaClient() },
}));
jest.mock("@query/token", () => ({
  useGetTokens: () => mockNativeTokenQuery,
  useGetAllTokenPrices: () => ({ data: {}, isFetched: true }),
  useGetGrc20Balances: () => mockGrc20BalancesQuery,
  useGetSwapExtensionBalances: () => mockSwapExtensionBalancesQuery,
}));

describe("native balance wallet events", () => {
  beforeEach(() => {
    mockCreateAdenaClient.mockReset().mockReturnValue(walletClient);
    walletClient.addEventChangedAccount.mockClear();
    walletClient.addEventChangedNetwork.mockClear();
    walletClient.addEstablishedSite.mockReset().mockResolvedValue({ code: 0 });
    walletClient.getAccount.mockReset();
    walletClient.switchNetwork.mockReset();
    getBalanceByKey.mockReset().mockReturnValue(new Promise(() => {}));
  });

  it("keeps a large native balance exact through token data readiness and display", async () => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    getBalanceByKey.mockResolvedValue("9007199254740993");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );

    const { result } = renderHook(() => useTokenData(), { wrapper });
    await waitFor(() => expect(result.current.hasBalanceData).toBe(true));
    expect(result.current.walletBalances[GNOT_TOKEN.path]).toBe("9007199254740993");
    expect(result.current.displayBalanceStringMap[GNOT_TOKEN.priceID]).toBe("9007199254.740993");
  });

  it.each(["account", "network"])("hides balances on %s change until a new balance is fetched", async event => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const firstKey = [QUERY_KEY.accountGnotTokenBalance, chain, "g1first", "ugnot"];
    const secondKey = [QUERY_KEY.accountGnotTokenBalance, chain, "g1second", "ugnot"];
    const unrelatedKey = ["unrelated", chain, "g1second"];
    const tokenKey = [QUERY_KEY.tokenBalancesByAddress, "g1first", chain];
    const extensionKey = [QUERY_KEY.swapExtensionBalance, "extension", "g1first", chain];
    client.setQueryData(tokenKey, 40);
    client.setQueryData(extensionKey, 50);
    client.setQueryData(firstKey, "10");
    client.setQueryData(secondKey, "20");
    client.setQueryData(unrelatedKey, 30);
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    store.set(WalletState.client, walletClient);
    store.set(WalletState.loadingConnect, "done");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const { result } = renderHook(() => useWallet(), { wrapper });
    expect(result.current.gnotBalanceRaw).toBe("10");
    const callback = event === "account"
      ? walletClient.addEventChangedAccount.mock.calls[0][0]
      : walletClient.addEventChangedNetwork.mock.calls[0][0];
    act(() => callback());
    expect(result.current.account).toBeNull();
    expect(result.current.gnotBalanceRaw).toBeUndefined();
    expect(client.getQueryData(secondKey)).toBeUndefined();
    expect(client.getQueryData(tokenKey)).toBeUndefined();
    expect(client.getQueryData(extensionKey)).toBeUndefined();
    expect(client.getQueryData(unrelatedKey)).toBe(30);

    getBalanceByKey.mockResolvedValue("21");
    act(() => store.set(WalletState.account, { address: "g1second", chainId: chain } as AccountModel));
    await waitFor(() => expect(getBalanceByKey).toHaveBeenCalledWith("g1second", "ugnot"));
    await waitFor(() => expect(result.current.gnotBalanceRaw).toBe("21"));
  });

  it.each(["account", "network"] as const)(
    "clears the current wallet on a fast %s mismatch while the other lookup is pending",
    async changed => {
      const chain = SUPPORT_CHAIN_IDS[0] || "dev.gnoswap";
      const network = createDeferred<string | null>();
      const accountLookup = createDeferred<{ status: "success"; data: { address: string; chainId: string } }>();
      const clientMock = {
        ...walletClient,
        getNetworkChainId: jest.fn(),
        getAccount: jest.fn(),
      };
      const otherAccount = { status: "success" as const, data: { address: "g1second", chainId: chain } };
      if (changed === "account") {
        clientMock.getNetworkChainId.mockReturnValue(network.promise);
        clientMock.getAccount.mockResolvedValue(otherAccount);
      } else {
        clientMock.getNetworkChainId.mockResolvedValue("other-chain");
        clientMock.getAccount.mockReturnValue(accountLookup.promise);
      }
      mockCreateAdenaClient.mockReturnValue(clientMock);

      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const tokenKey = [QUERY_KEY.tokenBalancesByAddress, "g1first", chain];
      queryClient.setQueryData(tokenKey, 40);
      const store = createStore();
      store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
      store.set(WalletState.client, clientMock);
      store.set(WalletState.loadingConnect, "done");
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>
      );
      const { result } = renderHook(() => {
        const wallet = useWallet();
        useAdenaAccountResync(wallet.walletClient, wallet.account, wallet.resyncAdenaAccount);
        return wallet;
      }, { wrapper });

      expect(result.current.account?.address).toBe("g1first");
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(clientMock.getNetworkChainId).toHaveBeenCalledTimes(1);
      expect(clientMock.getAccount).toHaveBeenCalledTimes(1);
      expect(result.current.account).toBeNull();
      expect(queryClient.getQueryData(tokenKey)).toBeUndefined();
      expect(mockCreateAdenaClient).toHaveBeenCalledTimes(1);

      await act(async () => {
        if (changed === "account") network.resolve("other-chain");
        else accountLookup.resolve(otherAccount);
      });
      expect(result.current.account).toBeNull();
      expect(mockCreateAdenaClient).toHaveBeenCalledTimes(1);
      queryClient.clear();
    },
  );

  it("does not expose cached Dev balances while Adena waits for a network switch or the next balance", async () => {
    const chainId = SUPPORT_CHAIN_IDS[0];
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    const address = "g1first";
    store.set(WalletState.account, { address, chainId } as AccountModel);
    store.set(WalletState.client, walletClient);
    queryClient.setQueryData([QUERY_KEY.accountGnotTokenBalance, chainId, address, "ugnot"], "10");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>
    );
    const { result } = renderHook(() => useWallet(), { wrapper });
    expect(result.current.gnotBalanceRaw).toBe("10");

    const approval = createDeferred<{ code: number }>();
    walletClient.switchNetwork.mockReturnValue(approval.promise);
    walletClient.getAccount.mockResolvedValue({ code: 0, status: "success", data: { address, chainId } });
    let switching!: Promise<void>;
    act(() => {
      switching = result.current.switchNetwork();
    });
    expect(result.current.isSwitchNetwork).toBe(true);
    expect(result.current.gnotBalanceRaw).toBeUndefined();

    const balance = createDeferred<string>();
    getBalanceByKey.mockReturnValue(balance.promise);
    await act(async () => {
      approval.resolve({ code: 0 });
      await switching;
    });
    expect(result.current.account?.address).toBe(address);
    expect(result.current.gnotBalanceRaw).toBeUndefined();
    await act(async () => { balance.resolve("12"); });
    await waitFor(() => expect(result.current.gnotBalanceRaw).toBe("12"));
  });

  it("discards an old pending account lookup and completes the queued resync", async () => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    store.set(WalletState.client, walletClient);
    store.set(WalletState.loadingConnect, "done");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    let resolveOld: (value: object) => void = () => undefined;
    walletClient.getAccount
      .mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ code: 0, data: { address: "g1second", chainId: chain } });
    const { result } = renderHook(() => useWallet(), { wrapper });
    await act(async () => {
      void result.current.connectAccount(walletClient);
    });
    expect(walletClient.getAccount).toHaveBeenCalledTimes(1);

    act(() => result.current.resyncAdenaAccount());
    expect(result.current.account).toBeNull();
    await act(async () => resolveOld({ code: 0, data: { address: "g1first", chainId: chain } }));
    await waitFor(() => expect(result.current.account?.address).toBe("g1second"));
    expect(walletClient.getAccount).toHaveBeenCalledTimes(2);
  });

  it("does not restore an account after disconnect while a lookup is pending", async () => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    store.set(WalletState.client, walletClient);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    let resolveOld: (value: object) => void = () => undefined;
    walletClient.getAccount.mockReturnValue(new Promise(resolve => { resolveOld = resolve; }));
    const { result } = renderHook(() => useWallet(), { wrapper });
    await act(async () => { void result.current.connectAccount(walletClient); });
    await act(async () => { await result.current.disconnectWallet(); });
    await act(async () => resolveOld({ code: 0, data: { address: "g1first", chainId: chain } }));
    expect(result.current.account).toBeNull();
    expect(walletClient.getAccount).toHaveBeenCalledTimes(1);
  });

  it("connects the new Adena client after disconnecting with an account lookup pending", async () => {
    const chainId = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(WalletState.client, walletClient);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    let resolveOld!: (value: object) => void;
    let resolveNew!: (value: object) => void;
    walletClient.getAccount.mockReturnValue(new Promise(resolve => { resolveOld = resolve; }));
    const newWalletClient = {
      ...walletClient,
      getAccount: jest.fn().mockReturnValue(new Promise(resolve => { resolveNew = resolve; })),
    };
    mockCreateAdenaClient.mockReturnValueOnce(newWalletClient);
    const { result } = renderHook(() => useWallet(), { wrapper });
    await act(async () => { void result.current.connectAccount(); });
    expect(walletClient.getAccount).toHaveBeenCalledTimes(1);

    await act(async () => { await result.current.disconnectWallet(); });
    act(() => { result.current.connectAdenaClient(); });
    await act(async () => { await result.current.connectAccount(); });
    expect(result.current.account).toBeNull();

    await act(async () => resolveOld({ code: 0, data: { address: "g1old", chainId } }));
    expect(result.current.account).toBeNull();
    expect(newWalletClient.getAccount).toHaveBeenCalledTimes(1);
    await act(async () => resolveNew({ code: 0, data: { address: "g1new", chainId } }));
    expect(result.current.account?.address).toBe("g1new");
  });

  it("does not let a pending Adena lookup or stale event replace a social wallet", async () => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    store.set(WalletState.client, walletClient);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    let resolveOld: (value: object) => void = () => undefined;
    walletClient.getAccount.mockReturnValue(new Promise(resolve => { resolveOld = resolve; }));
    const { result } = renderHook(() => useWallet(), { wrapper });
    const oldAccountEvent = walletClient.addEventChangedAccount.mock.calls[0][0];
    await act(async () => { void result.current.connectAccount(walletClient); });
    const socialClient = { getWalletType: () => "SOCIAL_WALLET" } as WalletClient;
    act(() => {
      store.set(WalletState.client, socialClient);
      store.set(WalletState.account, { address: "g1social", chainId: chain } as AccountModel);
    });
    act(() => oldAccountEvent());
    expect(result.current.account?.address).toBe("g1social");
    await act(async () => resolveOld({ code: 0, data: { address: "g1first", chainId: chain } }));
    expect(result.current.account?.address).toBe("g1social");
    expect(result.current.walletClient).toBe(socialClient);
  });
});
