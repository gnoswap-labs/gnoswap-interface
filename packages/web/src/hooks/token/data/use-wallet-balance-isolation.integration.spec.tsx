import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import { GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import { useLaunchpadHandler } from "@hooks/launchpad/data/use-launchpad-handler";
import { TokenModel } from "@models/token/token-model";
import { IBalancesByAddressResponse } from "@repositories/token/response/balance-by-address-response";
import { LaunchpadState } from "@states/index";
import { useTokenAmountInput } from "./use-token-amount-input";
import { useTokenData } from "./use-token-data";

const token: TokenModel = {
  ...GNOT_TOKEN,
  path: "gno.land/r/demo/usdc",
  priceID: "USDC",
  type: "GRC20",
  decimals: 6,
};
const getGrc20BalancesByAddress = jest.fn();
const refetchGnotBalance = jest.fn();
const wallet: {
  account: { address: string; chainId: string } | null;
  currentChainId: string;
  gnotBalanceRaw: string | undefined;
  availNetwork: boolean;
  connected: boolean;
  isSwitchNetwork: boolean;
  refetchGnotBalance: typeof refetchGnotBalance;
} = {
  account: { address: "g1first", chainId: "chain-a" },
  currentChainId: "chain-a",
  gnotBalanceRaw: "1000000",
  availNetwork: true,
  connected: true,
  isSwitchNetwork: false,
  refetchGnotBalance,
};
const response = (amount: string) => ({ data: [{ path: token.path, amount }], message: "success" });

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ tokenRepository: { getGrc20BalancesByAddress }, launchpadRepository: {} }),
}));
jest.mock("./use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (value: unknown) => value }) }));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: jest.fn(), removeReferrerFromLocalStorage: jest.fn() }),
}));
jest.mock("@hooks/common/use-prevent-scroll", () => ({ usePreventScroll: jest.fn() }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ processTx: jest.fn() }) }));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({ useConnectWalletModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@query/governance", () => ({ useGetMyDelegation: () => ({ data: undefined }) }));
jest.mock("@query/token", () => ({
  useGetTokens: () => ({ data: { tokens: [GNOT_TOKEN, GNS_TOKEN, token] }, isFetched: true, isLoading: false }),
  useGetAllTokenPrices: () => ({ data: {}, isFetched: true }),
  useGetGrc20Balances: jest.requireActual("@query/token/use-get-grc20-balances").useGetGrc20Balances,
  useGetSwapExtensionBalances: () => ({ data: {}, errors: {}, loading: {}, refetch: jest.fn() }),
}));

const renderConsumers = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <JotaiProvider><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>
  );
  return renderHook(() => ({ data: useTokenData(), input: useTokenAmountInput(token) }), { wrapper });
};

describe("wallet balance consumers", () => {
  beforeEach(() => {
    wallet.account = { address: "g1first", chainId: "chain-a" };
    wallet.currentChainId = "chain-a";
    wallet.gnotBalanceRaw = "1000000";
    wallet.availNetwork = true;
    wallet.connected = true;
    wallet.isSwitchNetwork = false;
    getGrc20BalancesByAddress.mockReset().mockResolvedValue(response("10000000"));
  });

  it("removes the previous wallet from raw, display and actionable input during a slow and failed switch", async () => {
    let rejectSecond: (error: Error) => void = () => undefined;
    getGrc20BalancesByAddress.mockImplementation((address: string) =>
      address === "g1first"
        ? Promise.resolve(response("10000000"))
        : new Promise((_resolve, reject) => { rejectSecond = reject; }),
    );
    const { result, rerender } = renderConsumers();
    await waitFor(() => expect(result.current.input.balance).toBe("10"));
    act(() => result.current.input.changeAmount("2"));
    expect(result.current.input.isAvailableDelegate).toBe(true);
    expect(result.current.data.balances[token.priceID]).toBe("10000000");
    expect(result.current.data.displayBalanceStringMap[token.priceID]).toBe("10");
    expect(result.current.data.displayBalanceStringMap[token.path]).toBe("10");

    wallet.account = { address: "g1second", chainId: "chain-a" };
    wallet.gnotBalanceRaw = undefined;
    rerender();
    expect(result.current.data.walletBalances[token.path]).toBeNull();
    expect(result.current.data.balances[token.priceID]).toBeNull();
    expect(result.current.data.displayBalanceStringMap[token.priceID]).toBeNull();
    expect(result.current.data.displayBalanceStringMap[token.path]).toBeNull();
    expect(result.current.input.balance).toBe("0");
    expect(result.current.input.isAvailableDelegate).toBe(false);
    await act(async () => rejectSecond(new Error("offline")));
    await waitFor(() => expect(result.current.data.isLoadingBalanceData).toBe(false));
    expect(result.current.input.balance).toBe("0");
    expect(result.current.input.isAvailableDelegate).toBe(false);
  });

  it("isolates a network change and disconnect, then enables the new wallet after it loads", async () => {
    const { result, rerender } = renderConsumers();
    await waitFor(() => expect(result.current.input.balance).toBe("10"));
    act(() => result.current.input.changeAmount("2"));
    let resolveChain: (value: IBalancesByAddressResponse) => void = () => undefined;
    getGrc20BalancesByAddress.mockReturnValue(new Promise(resolve => { resolveChain = resolve; }));
    wallet.account = { address: "g1first", chainId: "chain-b" };
    wallet.currentChainId = "chain-b";
    wallet.gnotBalanceRaw = undefined;
    rerender();
    expect(result.current.input.balance).toBe("0");
    expect(result.current.input.isAvailableDelegate).toBe(false);
    await act(async () => resolveChain(response("3000000")));
    await waitFor(() => expect(result.current.input.balance).toBe("3"));
    expect(result.current.input.isAvailableDelegate).toBe(true);

    wallet.account = null;
    wallet.connected = false;
    rerender();
    expect(result.current.data.balances[token.priceID]).toBeNull();
    expect(result.current.input.balance).toBe("0");
    expect(result.current.input.delegateButtonState).toBe("WALLET_LOGIN");

    getGrc20BalancesByAddress.mockResolvedValue(response("1000000"));
    wallet.account = { address: "g1third", chainId: "chain-b" };
    wallet.connected = true;
    rerender();
    expect(result.current.input.isAvailableDelegate).toBe(false);
    await waitFor(() => expect(result.current.input.balance).toBe("1"));
    expect(result.current.input.isAvailableDelegate).toBe(false);
  });

  it("uses exact decimal strings for inputs even above the safe integer limit", async () => {
    getGrc20BalancesByAddress.mockResolvedValue(response("9007199254740993"));
    const { result } = renderConsumers();
    await waitFor(() => expect(result.current.input.balance).toBe("9,007,199,254.740993"));
    act(() => result.current.input.changeAmount("9007199254.740994"));
    expect(result.current.input.isAvailableDelegate).toBe(false);
    act(() => result.current.input.changeAmount("9007199254.740993"));
    expect(result.current.input.isAvailableDelegate).toBe(true);
  });

  it("refreshes current wallet balances when consumers request an update", async () => {
    refetchGnotBalance.mockReset().mockResolvedValue(undefined);
    const { result } = renderConsumers();
    await waitFor(() => expect(result.current.input.balance).toBe("10"));
    getGrc20BalancesByAddress.mockResolvedValue(response("7000000"));
    await act(async () => result.current.data.updateBalances());
    await waitFor(() => expect(result.current.input.balance).toBe("7"));
    expect(refetchGnotBalance).toHaveBeenCalledTimes(1);
  });

  it("disables Launchpad deposit as soon as the new wallet balance is unavailable", async () => {
    const tenGns = (10n * 10n ** BigInt(GNS_TOKEN.decimals)).toString();
    getGrc20BalancesByAddress.mockResolvedValue({
      data: [{ path: GNS_TOKEN.path, amount: tenGns }],
      message: "success",
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(LaunchpadState.selectLaunchpadPool, 1);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>
    );
    const { result, rerender } = renderHook(() => useLaunchpadHandler(), { wrapper });
    await waitFor(() => expect(result.current.gnsAmountInput.balance).toBe("10"));
    act(() => result.current.gnsAmountInput.changeAmount("2"));
    expect(result.current.isAvailableDeposit).toBe(true);
    getGrc20BalancesByAddress.mockReturnValue(new Promise(() => {}));
    wallet.account = { address: "g1second", chainId: "chain-a" };
    wallet.gnotBalanceRaw = undefined;
    rerender();
    expect(result.current.gnsAmountInput.balance).toBe("0");
    expect(result.current.isAvailableDeposit).toBe(false);
    expect(result.current.depositButtonState).toBe("INSUFFICIENT_BALANCE");
  });
});
