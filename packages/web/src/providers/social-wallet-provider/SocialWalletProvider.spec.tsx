import React from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";

import { SUPPORT_CHAIN_IDS } from "@constants/environment.constant";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { ACCOUNT_SESSION_INFO_KEY, GNOSWAP_SOCIAL_LOGIN_TYPE_KEY, GNOSWAP_WALLET_TYPE_KEY } from "@states/common";
import { SocialWalletProvider } from "./SocialWalletProvider";

const mockCreateSocial = jest.fn();
const mockAdena = {
  getWalletType: () => "ADENA",
  initAdena: jest.fn(),
  addEventChangedAccount: jest.fn(),
  addEventChangedNetwork: jest.fn(),
  addEstablishedSite: jest.fn().mockResolvedValue({ code: 0 }),
  getAccount: jest.fn(),
};
const mockRepository = { setConnectedWallet: jest.fn() };

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ accountRepository: mockRepository }),
}));
jest.mock("@hooks/wallet/ui/use-connected-social-wallet-modal", () => ({
  useConnectedSocialWalletModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@common/clients/wallet-client/social/social-wallet-client", () => ({
  SocialWalletClient: { createSocialWalletClient: (...args: unknown[]) => mockCreateSocial(...args) },
}));
jest.mock("@common/clients/wallet-client/adena", () => ({
  AdenaClient: { createAdenaClient: () => mockAdena },
}));
jest.mock("@query/address", () => ({
  useGetTokenBalancesFromChain: () => ({ refetch: jest.fn() }),
}));

const socialClient = () => ({
  getWalletType: () => "SOCIAL_WALLET",
  getLoginType: () => "google",
  initSocialWallet: jest.fn(),
  addEventChangedAccount: jest.fn(),
  addEventChangedNetwork: jest.fn(),
});

// Node 20, the project's supported runtime, does not provide Promise.withResolvers.
function pendingSocialClient() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>(done => { resolve = done; });
  mockCreateSocial.mockReturnValueOnce(promise);
  return resolve;
}

function renderWallet() {
  const store = createStore();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <SocialWalletProvider>{children}</SocialWalletProvider>
      </QueryClientProvider>
    </Provider>
  );
  return renderHook(() => useWallet(), { wrapper });
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  jest.clearAllMocks();
  sessionStorage.setItem(ACCOUNT_SESSION_INFO_KEY, JSON.stringify({ address: "g1social", chainId: SUPPORT_CHAIN_IDS[0] }));
  sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
  sessionStorage.setItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY, "google");
  mockAdena.getAccount.mockResolvedValue({ code: 0, data: { address: "g1adena", chainId: SUPPORT_CHAIN_IDS[0] } });
});

describe("social wallet session restore", () => {
  it.each(["success", "null"])("does not replace Adena with a late %s restore", async outcome => {
    const resolveSocial = pendingSocialClient();
    const social = socialClient();
    const { result } = renderWallet();
    let restore!: Promise<void>;
    act(() => { restore = result.current.initSession(); });
    expect(mockCreateSocial).toHaveBeenCalledWith("google", undefined);
    act(() => { result.current.connectAdenaClient(); });
    await act(async () => { await result.current.connectAccount(); });
    expect(result.current.account?.address).toBe("g1adena");
    expect(result.current.walletClient).toBe(mockAdena);

    await act(async () => { resolveSocial(outcome === "success" ? social : null); await restore; });
    expect(result.current.account?.address).toBe("g1adena");
    expect(result.current.walletClient).toBe(mockAdena);
    expect(result.current.wallet).toBe(mockAdena);
    expect(result.current.connected).toBe(true);
    expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBe("ADENA");
    expect(sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY)).toBe("google");
    expect(JSON.parse(sessionStorage.getItem(ACCOUNT_SESSION_INFO_KEY) || "null").address).toBe("g1adena");
    expect(social.initSocialWallet).not.toHaveBeenCalled();
  });

  it("restores and initializes the social client when the selection is unchanged", async () => {
    const resolveSocial = pendingSocialClient();
    const social = socialClient();
    const { result } = renderWallet();
    let restore!: Promise<void>;
    act(() => { restore = result.current.initSession(); });
    await act(async () => { resolveSocial(social); await restore; });
    expect(result.current.walletClient).toBe(social);
    expect(social.initSocialWallet).toHaveBeenCalledWith("google", undefined);
    expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBe("SOCIAL_WALLET");
    expect(sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY)).toBe("google");
  });

  it("does not restore a social client after disconnect", async () => {
    const resolveSocial = pendingSocialClient();
    const social = socialClient();
    const { result } = renderWallet();
    let restore!: Promise<void>;
    act(() => { restore = result.current.initSession(); });
    await act(async () => { await result.current.disconnectWallet(); });
    await act(async () => { resolveSocial(social); await restore; });
    expect(result.current.walletClient).toBeNull();
    expect(result.current.account).toBeNull();
    expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBeNull();
    expect(sessionStorage.getItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY)).toBeNull();
    expect(social.initSocialWallet).not.toHaveBeenCalled();
  });

  it("does not let an older restore replace a completed restore", async () => {
    const resolveFirst = pendingSocialClient();
    const resolveSecond = pendingSocialClient();
    const first = socialClient();
    const second = socialClient();
    const { result } = renderWallet();
    let firstRestore!: Promise<void>;
    let secondRestore!: Promise<void>;
    act(() => {
      firstRestore = result.current.initSession();
      secondRestore = result.current.initSession();
    });
    await act(async () => { resolveSecond(second); await secondRestore; });
    await act(async () => { resolveFirst(first); await firstRestore; });
    expect(result.current.walletClient).toBe(second);
    expect(second.initSocialWallet).toHaveBeenCalledWith("google", undefined);
    expect(first.initSocialWallet).not.toHaveBeenCalled();
  });

  it("does not revive a previous session after disconnect and reselection", async () => {
    const resolveSocial = pendingSocialClient();
    const social = socialClient();
    const { result } = renderWallet();
    let restore!: Promise<void>;
    act(() => { restore = result.current.initSession(); });
    await act(async () => { await result.current.disconnectWallet(); });
    sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
    sessionStorage.setItem(GNOSWAP_SOCIAL_LOGIN_TYPE_KEY, "google");
    await act(async () => { resolveSocial(social); await restore; });
    expect(result.current.walletClient).toBeNull();
    expect(social.initSocialWallet).not.toHaveBeenCalled();
  });
});
