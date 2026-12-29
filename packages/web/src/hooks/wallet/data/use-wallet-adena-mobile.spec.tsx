import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { AccountModel } from "@models/account/account-model";
import { ACCOUNT_SESSION_INFO_KEY, GNOSWAP_WALLET_TYPE_KEY } from "@states/common";
import { WalletState } from "@states/index";

import { useWallet } from "./use-wallet";

const CHAIN = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID || "dev.gnoswap";
let mockHasSession = true;
const mockClient = {
  getWalletType: () => "ADENA_MOBILE",
  getNetworkChainId: async () => CHAIN,
  addEstablishedSite: jest.fn(async () => ({ code: 0 })),
  getAccount: jest.fn(async () => ({
    code: 0, status: "success", type: "GET_ACCOUNT", message: "",
    data: { address: "g1mobile", chainId: CHAIN, status: "ACTIVE", accountNumber: "1", sequence: "2", coins: "", publicKey: { "@type": "", value: "" } },
  })),
  addEventChangedAccount: jest.fn(),
  addEventChangedNetwork: jest.fn(),
  disconnect: jest.fn(async () => undefined),
};

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  DEFAULT_CHAIN_ID: process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID || "dev.gnoswap",
  SUPPORT_CHAIN_IDS: [process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID || "dev.gnoswap"],
}));
jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  AdenaMobileClient: jest.fn(() => mockClient),
  hasAdenaMobileSession: () => mockHasSession,
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    accountRepository: { getBalanceByKey: () => new Promise(() => {}), setConnectedWallet: jest.fn() },
  }),
}));
jest.mock("@hooks/common/use-social-wallet-context", () => ({
  useSocialWalletContext: () => ({ disconnect: jest.fn(), connectSocialWalletClient: jest.fn() }),
}));

const setup = () => {
  const store = createStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    </Provider>
  );
  return { store, ...renderHook(() => useWallet(), { wrapper }) };
};

describe("useWallet with Adena Mobile", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockHasSession = true;
    mockClient.disconnect.mockClear();
  });

  it("connects the account of the session and remembers the wallet type", async () => {
    const { result, store } = setup();
    act(() => result.current.connectAdenaMobileClient());
    expect(store.get(WalletState.client)).toBe(mockClient);

    await act(async () => { await result.current.connectAccount(); });
    expect(result.current.account?.address).toBe("g1mobile");
    expect(result.current.walletType.type).toBe("ADENA_MOBILE");
    expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBe("ADENA_MOBILE");
  });

  it.each([[true], [false]])("restores after a refresh only a live session (%s)", async live => {
    mockHasSession = live;
    sessionStorage.setItem(ACCOUNT_SESSION_INFO_KEY, "{}");
    sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA_MOBILE");
    const { result, store } = setup();

    await act(async () => { await result.current.initSession(); });
    expect(store.get(WalletState.client)).toBe(live ? mockClient : null);
    expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBe(live ? "ADENA_MOBILE" : null);
  });

  it("restores a live session saved before its account was loaded", async () => {
    sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA_MOBILE");
    const { result, store } = setup();

    await act(async () => { await result.current.initSession(); });
    expect(store.get(WalletState.client)).toBe(mockClient);
  });

  it("ends the session in the wallet on disconnect", async () => {
    const { result, store } = setup();
    act(() => {
      store.set(WalletState.client, mockClient as unknown as WalletClient);
      store.set(WalletState.account, { address: "g1mobile", chainId: CHAIN } as AccountModel);
    });

    await act(async () => { await result.current.disconnectWallet(); });
    expect(mockClient.disconnect).toHaveBeenCalledTimes(1);
    expect(store.get(WalletState.client)).toBeNull();
  });
});
