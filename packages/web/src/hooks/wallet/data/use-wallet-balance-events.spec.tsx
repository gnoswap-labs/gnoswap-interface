import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { SUPPORT_CHAIN_IDS } from "@constants/environment.constant";
import { AccountModel } from "@models/account/account-model";
import { QUERY_KEY } from "@query/query-keys";
import { WalletState } from "@states/index";
import { useWallet } from "./use-wallet";

const getBalanceByKey = jest.fn();
const walletClient = {
  getWalletType: () => "ADENA",
  addEventChangedAccount: jest.fn(),
  addEventChangedNetwork: jest.fn(),
  addEstablishedSite: jest.fn(),
  getAccount: jest.fn(),
  initAdena: jest.fn(),
} as unknown as WalletClient & {
  addEventChangedAccount: jest.Mock;
  addEventChangedNetwork: jest.Mock;
  addEstablishedSite: jest.Mock;
  getAccount: jest.Mock;
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ accountRepository: { getBalanceByKey, setConnectedWallet: jest.fn() } }),
}));
jest.mock("@hooks/common/use-social-wallet-context", () => ({
  useSocialWalletContext: () => ({ disconnect: jest.fn(), connectSocialWalletClient: jest.fn() }),
}));
jest.mock("@common/clients/wallet-client/adena", () => ({
  AdenaClient: { createAdenaClient: () => walletClient },
}));

describe("native balance wallet events", () => {
  beforeEach(() => {
    walletClient.addEventChangedAccount.mockClear();
    walletClient.addEventChangedNetwork.mockClear();
    walletClient.addEstablishedSite.mockReset().mockResolvedValue({ code: 0 });
    walletClient.getAccount.mockReset();
    getBalanceByKey.mockReset().mockReturnValue(new Promise(() => {}));
  });

  it.each(["account", "network"])("invalidates the real native key and hides the old account on %s change", async event => {
    const chain = SUPPORT_CHAIN_IDS[0];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const firstKey = [QUERY_KEY.accountGnotTokenBalance, chain, "g1first", "ugnot"];
    const secondKey = [QUERY_KEY.accountGnotTokenBalance, chain, "g1second", "ugnot"];
    const unrelatedKey = ["unrelated", chain, "g1second"];
    client.setQueryData(firstKey, 10);
    client.setQueryData(secondKey, 20);
    client.setQueryData(unrelatedKey, 30);
    const store = createStore();
    store.set(WalletState.account, { address: "g1first", chainId: chain } as AccountModel);
    store.set(WalletState.client, walletClient);
    store.set(WalletState.loadingConnect, "done");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const { result } = renderHook(() => useWallet(), { wrapper });
    expect(result.current.gnotBalance).toBe(10);
    const callback = event === "account"
      ? walletClient.addEventChangedAccount.mock.calls[0][0]
      : walletClient.addEventChangedNetwork.mock.calls[0][0];
    act(() => callback());
    expect(result.current.account).toBeNull();
    expect(result.current.gnotBalance).toBeUndefined();
    expect(client.getQueryState(secondKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(unrelatedKey)?.isInvalidated).toBe(false);

    act(() => store.set(WalletState.account, { address: "g1second", chainId: chain } as AccountModel));
    await waitFor(() => expect(getBalanceByKey).toHaveBeenCalledWith("g1second", "ugnot"));
    expect(result.current.gnotBalance).toBe(20);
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
