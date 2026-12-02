import { act, renderHook } from "@testing-library/react";

import { TokenModel } from "@models/token/token-model";

import { useSwap } from "./use-swap";

const useGetRoutesMock = jest.fn();
const sendExactInSwapRoute = jest.fn(async () => ({ code: 0, data: null, status: "success", type: "" }));
const sendExactOutSwapRoute = jest.fn(async () => ({ code: 0, data: null, status: "success", type: "" }));
const getRoutes = jest.fn();
const makeExactInSwapRouteMessages = jest.fn(async () => [{ caller: "g1user" }]);
const makeWrapTokenMessages = jest.fn(async () => [{ caller: "g1user", func: "Deposit" }]);

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    swapRouterRepository: {
      sendExactInSwapRoute,
      sendExactOutSwapRoute,
      getRoutes,
      makeExactInSwapRouteMessages,
      makeWrapTokenMessages,
    },
  }),
}));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: () => null }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "g1user" } }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ tokens: [], isFetched: true }),
}));
jest.mock("@query/router", () => ({
  useGetRoutes: (...args: unknown[]) => useGetRoutesMock(...args),
}));

const createToken = (symbol: string): TokenModel => ({
  path: `gno.land/r/demo/${symbol.toLowerCase()}`,
  type: "GRC20",
  chainId: "dev.gnoswap",
  name: symbol,
  symbol,
  displaySymbol: symbol,
  decimals: 6,
  logoURI: "",
  createdAt: "2026-05-19T00:00:00Z",
  priceID: `gno.land/r/demo/${symbol.toLowerCase()}`,
});

// On-chain USDC balance (raw 62667447936264477) that exceeds Number.MAX_SAFE_INTEGER
const LARGE_AMOUNT = "62667447936.264477";

describe("useSwap quotes and amount precision", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useGetRoutesMock.mockReset();
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: "1000000",
        feeAmount: "1500",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });
    sendExactInSwapRoute.mockClear();
    sendExactOutSwapRoute.mockClear();
    getRoutes.mockReset();
    getRoutes.mockResolvedValue({
      estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
      amount: "2000000",
      feeAmount: "3000",
      status: "SUCCESS",
    });
    makeExactInSwapRouteMessages.mockClear();
    makeWrapTokenMessages.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("forwards the exact amount string to the route lookup and the swap transaction", async () => {
    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    act(() => {
      result.current.updateSwapAmount(LARGE_AMOUNT);
    });
    act(() => {
      jest.advanceTimersByTime(1_000);
    });

    const lastRouteRequest = useGetRoutesMock.mock.calls[useGetRoutesMock.mock.calls.length - 1][0];
    expect(lastRouteRequest.tokenAmount).toBe(LARGE_AMOUNT);
    expect(typeof lastRouteRequest.tokenAmount).toBe("string");

    await act(async () => {
      await result.current.swap(result.current.estimatedRoutes || [], LARGE_AMOUNT);
    });

    expect(sendExactInSwapRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenAmount: LARGE_AMOUNT,
        tokenAmountLimit: "0.995",
      }),
    );
  });

  it.each([
    ["EXACT_IN", "62354110696.583154"],
    ["EXACT_OUT", "62980785175.9458"],
  ] as const)("keeps a large %s API estimate exact through the signed limit", async (direction, expectedLimit) => {
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "62667447936264477", amountOut: "62667447936264477", pools: [] }],
        amount: "62667447936264477",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });
    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction, slippage: 0.5 }),
    );
    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));

    expect(result.current.estimatedAmount).toBe(LARGE_AMOUNT);
    expect(result.current.tokenAmountLimit).toBe(expectedLimit);
    await act(async () => {
      await result.current.swap(result.current.estimatedRoutes || [], "1");
    });
    const send = direction === "EXACT_IN" ? sendExactInSwapRoute : sendExactOutSwapRoute;
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ tokenAmountLimit: expectedLimit }));
  });

  it("keeps fractional slippage exact before applying the atomic-unit limit", () => {
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "1", amountOut: "1000000000000000000000000", pools: [] }],
        amount: "1000000000000000000000000",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });
    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 1e-14 }),
    );
    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));

    expect(result.current.tokenAmountLimit).toBe("999999999999999900");
  });

  it("does not request or submit a swap when both token paths are identical", async () => {
    const token = createToken("USDC");
    const { result } = renderHook(() =>
      useSwap({ tokenA: token, tokenB: { ...token }, direction: "EXACT_IN", slippage: 0.5 }),
    );

    act(() => {
      result.current.updateSwapAmount("1");
    });
    act(() => {
      jest.advanceTimersByTime(1_000);
    });

    expect(useGetRoutesMock.mock.lastCall?.[1]).toEqual({ enabled: false });
    await act(async () => {
      await result.current.swap(result.current.estimatedRoutes || [], "1");
    });
    expect(sendExactInSwapRoute).not.toHaveBeenCalled();
  });

  it("keeps the previous quote unavailable while a new input is debouncing", () => {
    useGetRoutesMock.mockImplementation(({ tokenAmount }) => ({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: tokenAmount === "111" ? "200158845" : "1898308",
        feeAmount: tokenAmount === "111" ? "300689" : "2851",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    }));

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));
    expect(result.current.estimatedAmount).toBe("1.898308");
    expect(result.current.estimatedFeeAmountRaw).toBe("2851");

    act(() => result.current.updateSwapAmount("111"));
    expect(result.current.swapState).toBe("LOADING");
    expect(result.current.estimatedAmount).toBeNull();
    expect(result.current.estimatedFeeAmountRaw).toBeNull();
    expect(result.current.estimatedRoutes).toBeNull();

    act(() => jest.advanceTimersByTime(1_000));
    expect(result.current.swapState).toBe("SUCCESS");
    expect(result.current.estimatedAmount).toBe("200.158845");
    expect(result.current.estimatedFeeAmountRaw).toBe("300689");
  });

  it("rounds the exact-out maximum input up at an atomic-unit boundary", async () => {
    // Estimated input of 1 raw unit (0.000001) with 0.5% slippage must allow 2 raw units
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: "1",
        feeAmount: "0",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_OUT", slippage: 0.5 }),
    );

    act(() => {
      result.current.updateSwapAmount("1");
    });
    act(() => {
      jest.advanceTimersByTime(1_000);
    });

    expect(result.current.estimatedAmount).toBe("0.000001");
    expect(result.current.tokenAmountLimit).toBe("0.000002");

    await act(async () => {
      await result.current.swap(result.current.estimatedRoutes || [], "1");
    });

    expect(sendExactOutSwapRoute).toHaveBeenCalledWith(
      expect.objectContaining({ tokenAmount: "1", tokenAmountLimit: "0.000002" }),
    );
  });

  it("applies slippage to the final exact-in quote without taking the router fee off it again", () => {
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: "2000000",
        feeAmount: "3000",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));

    // 2 ATOM is what the user receives; the 0.003 ATOM fee is already out of it
    expect(result.current.estimatedAmount).toBe("2");
    expect(result.current.estimatedFeeAmountRaw).toBe("3000");
    expect(result.current.tokenAmountLimit).toBe("1.99");
  });

  it("keeps the router fee in output units for an exact-out quote, which is the input to pay", () => {
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: "1500000",
        feeAmount: "4500",
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_OUT", slippage: 0.5 }),
    );

    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));

    // 1.5 USDC, fee included, pays for the 1 ATOM; the fee itself is 0.0045 ATOM
    expect(result.current.estimatedAmount).toBe("1.5");
    expect(result.current.estimatedFeeAmountRaw).toBe("4500");
    expect(result.current.tokenAmountLimit).toBe("1.5075");
  });

  it.each([
    ["reports a true zero fee as zero", "0", "0"],
    ["has no fee when the quote lacks one", undefined, null],
    ["ignores a fee that is not a raw integer", "1.5", null],
  ])("%s", (_name, feeAmount, expected) => {
    useGetRoutesMock.mockReturnValue({
      data: {
        estimatedRoutes: [{ quote: 100, amountIn: "0", amountOut: "0", pools: [] }],
        amount: "2000000",
        feeAmount,
        status: "SUCCESS",
      },
      isLoading: false,
      isRefetching: false,
      error: null,
    });

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    act(() => result.current.updateSwapAmount("1"));
    act(() => jest.advanceTimersByTime(1_000));

    expect(result.current.estimatedAmount).toBe("2");
    expect(result.current.estimatedFeeAmountRaw).toBe(expected);
  });

  it("builds the max-amount messages from routes looked up for that amount", async () => {
    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    // 1.5 USDC in raw units, the shape the reserve estimate hands over.
    const messages = await result.current.makeMaxAmountMessages("1500000");

    // Routes are looked up for the candidate amount rather than the current input.
    expect(getRoutes).toHaveBeenCalledWith(expect.objectContaining({ exactType: "EXACT_IN", tokenAmount: "1.5" }));
    expect(makeExactInSwapRouteMessages).toHaveBeenCalledWith(
      expect.objectContaining({ tokenAmount: "1.5", tokenAmountLimit: "1.99" }),
    );
    expect(messages).toHaveLength(1);
  });

  it("builds no max-amount messages when the amount has no route", async () => {
    getRoutes.mockResolvedValue({ estimatedRoutes: [], amount: "0", feeAmount: "0", status: "NO_LIQUIDITY" });

    const { result } = renderHook(() =>
      useSwap({ tokenA: createToken("USDC"), tokenB: createToken("ATOM"), direction: "EXACT_IN", slippage: 0.5 }),
    );

    await expect(result.current.makeMaxAmountMessages("1500000")).resolves.toEqual([]);
    expect(makeExactInSwapRouteMessages).not.toHaveBeenCalled();
  });

  it("weighs a GNOT to wrapped-GNOT max as the wrap the submit path broadcasts", async () => {
    const gnot: TokenModel = {
      ...createToken("GNOT"),
      type: "Native",
      path: "ugnot",
      wrappedPath: "gno.land/r/demo/wugnot",
    };
    const wugnot: TokenModel = { ...createToken("WUGNOT"), path: "gno.land/r/demo/wugnot" };

    const { result } = renderHook(() =>
      useSwap({ tokenA: gnot, tokenB: wugnot, direction: "EXACT_IN", slippage: 0.5 }),
    );

    const messages = await result.current.makeMaxAmountMessages("1500000");

    expect(makeWrapTokenMessages).toHaveBeenCalledWith({ token: gnot, tokenAmount: "1.5" });
    // No pool is involved, so the router is never asked.
    expect(getRoutes).not.toHaveBeenCalled();
    expect(makeExactInSwapRouteMessages).not.toHaveBeenCalled();
    expect(messages).toHaveLength(1);
  });
});
