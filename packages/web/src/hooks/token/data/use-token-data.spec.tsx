import { renderHook } from "@testing-library/react";
import { GNOT_TOKEN } from "@common/values/token-constant";
import { TokenModel } from "@models/token/token-model";

import { useTokenData } from "./use-token-data";

const useGetGrc20Balances = jest.fn();
const mockRefetchGnotBalance = jest.fn();
const token: TokenModel = {
  ...GNOT_TOKEN,
  path: "gno.land/r/demo/usdc",
  priceID: "USDC",
  type: "GRC20",
};
const tokenQuery = { data: { tokens: [] as TokenModel[] }, isFetched: true, isLoading: false };
const wallet: {
  account: { address: string };
  gnotBalanceRaw: string | null | undefined;
  availNetwork: boolean;
  isInitialLoadingGnotBalance: boolean;
} = {
  account: { address: "g1test" },
  gnotBalanceRaw: "0",
  availNetwork: true,
  isInitialLoadingGnotBalance: false,
};

jest.mock("@query/token", () => ({
  useGetTokens: () => tokenQuery,
  useGetAllTokenPrices: () => ({ data: {}, isFetched: true }),
  useGetGrc20Balances: (...args: unknown[]) => useGetGrc20Balances(...args),
  useGetSwapExtensionBalances: () => ({
    data: {},
    errors: {},
    loading: {},
    refetch: jest.fn(),
  }),
}));

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ ...wallet, refetchGnotBalance: mockRefetchGnotBalance }),
}));

jest.mock("./use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));

describe("useTokenData balance availability", () => {
  beforeEach(() => {
    tokenQuery.data.tokens = [];
    tokenQuery.isLoading = false;
    wallet.account.address = "g1test";
    wallet.gnotBalanceRaw = "0";
    wallet.isInitialLoadingGnotBalance = false;
  });

  it("does not mark a null GRC20 payload as available, but accepts an empty balance list", () => {
    useGetGrc20Balances.mockReturnValue({ data: { data: null }, isLoading: false });
    const { result, rerender } = renderHook(() => useTokenData());
    expect(result.current.hasBalanceData).toBe(false);

    useGetGrc20Balances.mockReturnValue({ data: { data: [] }, isLoading: false });
    rerender();
    expect(result.current.hasBalanceData).toBe(true);
  });

  it("derives current wallet amounts directly and retains them during refetch", () => {
    tokenQuery.data.tokens = [GNOT_TOKEN, token];
    wallet.gnotBalanceRaw = "100";
    useGetGrc20Balances.mockReturnValue({ data: { data: [{ path: token.path, amount: "200" }] }, isLoading: false });
    const { result, rerender } = renderHook(() => useTokenData());
    expect(result.current.walletBalances).toEqual({ [GNOT_TOKEN.path]: "100", [token.path]: "200" });

    useGetGrc20Balances.mockReturnValue({ data: { data: [{ path: token.path, amount: "200" }] }, isLoading: true });
    rerender();
    expect(result.current.hasBalanceData).toBe(true);
    expect(result.current.isLoadingBalanceData).toBe(true);
    expect(result.current.walletBalances).toEqual({ [GNOT_TOKEN.path]: "100", [token.path]: "200" });

    wallet.account.address = "g1new";
    wallet.gnotBalanceRaw = undefined;
    wallet.isInitialLoadingGnotBalance = true;
    useGetGrc20Balances.mockReturnValue({ data: undefined, isLoading: true });
    rerender();
    expect(result.current.hasBalanceData).toBe(false);
    expect(result.current.loadingBalance).toBe(true);
    expect(result.current.walletBalances).toEqual({ [GNOT_TOKEN.path]: null, [token.path]: null });

    wallet.gnotBalanceRaw = "10";
    wallet.isInitialLoadingGnotBalance = false;
    useGetGrc20Balances.mockReturnValue({ data: { data: [{ path: token.path, amount: "20" }] }, isLoading: false });
    rerender();
    expect(result.current.loadingBalance).toBe(false);
    expect(result.current.walletBalances).toEqual({ [GNOT_TOKEN.path]: "10", [token.path]: "20" });
  });

  it("keeps missing native data unavailable and includes pending metadata in wallet loading", () => {
    useGetGrc20Balances.mockReturnValue({ data: { data: [] }, isLoading: false });
    wallet.gnotBalanceRaw = undefined;
    wallet.isInitialLoadingGnotBalance = true;
    const { result, rerender } = renderHook(() => useTokenData());
    expect(result.current.hasBalanceData).toBe(false);
    expect(result.current.loadingBalance).toBe(true);
    expect(result.current.isLoadingBalanceData).toBe(false);

    wallet.gnotBalanceRaw = "0";
    wallet.isInitialLoadingGnotBalance = false;
    tokenQuery.isLoading = true;
    rerender();
    expect(result.current.isLoadingBalanceData).toBe(true);
    expect(result.current.walletBalances).toEqual({});
  });

  it("preserves raw native and GRC20 units above the safe integer limit and known zero balances", () => {
    tokenQuery.data.tokens = [GNOT_TOKEN, token];
    wallet.gnotBalanceRaw = "9007199254740993";
    useGetGrc20Balances.mockReturnValue({
      data: { data: [{ path: token.path, amount: "9007199254740993" }] },
      isLoading: false,
    });
    const { result, rerender } = renderHook(() => useTokenData());
    expect(result.current.walletBalances[GNOT_TOKEN.path]).toBe("9007199254740993");
    expect(result.current.displayBalanceStringMap[token.priceID]).toBe("9007199254.740993");
    expect(result.current.displayBalanceStringMap[token.path]).toBe("9007199254.740993");
    expect(result.current.hasBalanceData).toBe(true);

    useGetGrc20Balances.mockReturnValue({ data: { data: [] }, isLoading: false });
    rerender();
    expect(result.current.displayBalanceStringMap[token.priceID]).toBe("0");
    expect(result.current.displayBalanceStringMap[token.path]).toBe("0");
  });

  it("keeps path balances distinct when price IDs collide", () => {
    const secondToken = { ...token, path: "gno.land/r/demo/usdt" };
    const collidingPathToken = { ...token, path: token.priceID, priceID: "OTHER" };
    tokenQuery.data.tokens = [token, secondToken, collidingPathToken];
    useGetGrc20Balances.mockReturnValue({
      data: {
        data: [
          { path: token.path, amount: "1000000" },
          { path: secondToken.path, amount: "2000000" },
          { path: collidingPathToken.path, amount: "3000000" },
        ],
      },
      isLoading: false,
    });
    const { result, rerender } = renderHook(() => useTokenData());
    expect(result.current.displayBalanceStringMap[token.path]).toBe("1");
    expect(result.current.displayBalanceStringMap[secondToken.path]).toBe("2");
    expect(result.current.displayBalanceStringMap[collidingPathToken.path]).toBe("3");
    expect(result.current.displayBalanceStringMap[collidingPathToken.priceID]).toBe("3");

    tokenQuery.data.tokens = [token, secondToken];
    rerender();
    expect(result.current.displayBalanceStringMap[token.priceID]).toBe("2");
  });

  it("exposes large raw balances exactly by price ID", () => {
    tokenQuery.data.tokens = [GNOT_TOKEN, token];
    wallet.gnotBalanceRaw = "9007199254740993";
    useGetGrc20Balances.mockReturnValue({
      data: { data: [{ path: token.path, amount: "9007199254740995" }] },
      isLoading: false,
      refetch: jest.fn(),
    });
    const { result } = renderHook(() => useTokenData());
    expect(result.current.balances).toEqual({
      [GNOT_TOKEN.priceID]: "9007199254740993",
      [token.priceID]: "9007199254740995",
    });
  });
});
