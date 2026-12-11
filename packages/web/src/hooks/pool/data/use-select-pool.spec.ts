import { QueryClient, QueryClientProvider, useIsFetching } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { createElement, ReactNode } from "react";

import { initialDetailPool } from "@models/pool/pool-detail-model";
import { TokenModel } from "@models/token/token-model";
import { QUERY_KEY } from "@query/query-keys";
import { createDeferred } from "@test/deferred";
import { encryptId } from "@utils/common";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { tickToPrice } from "@utils/swap-utils";
import { useSelectPool } from "./use-select-pool";

const mockPoolRepository = {
  getPoolDetailByPoolPath: jest.fn(),
  getPoolLiquidity: jest.fn(),
  getPoolSqrtPriceX96: jest.fn(),
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: mockPoolRepository, currentChainId: "test" }),
}));
jest.mock("next/router", () => ({ useRouter: () => ({ pathname: "/earn/pool/add" }) }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ currentChainId: "test" }) }));
jest.mock("./use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));

const tokenA: TokenModel = {
  path: "gno.land/r/test/token_a",
  type: "GRC20",
  chainId: "test",
  name: "Token A",
  symbol: "A",
  displaySymbol: "A",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: "token_a",
};
const tokenB: TokenModel = { ...tokenA, path: "gno.land/r/test/token_b", symbol: "B", priceID: "token_b" };
const poolPath = `${tokenA.path}:${tokenB.path}:3000`;
const poolKey = [QUERY_KEY.poolFromDb, encryptId(poolPath)];
const liquidityKey = [QUERY_KEY.poolLiquidity, poolPath, "test"];
const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, poolPath, "test"];
const Q96 = 2n ** 96n;
const previousPool = { ...initialDetailPool, tokenA, tokenB, price: 1, currentTick: 0 };
const updatedPool = { ...previousPool, price: 4, currentTick: 13863 };

describe("useSelectPool cache freshness", () => {
  let client: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          refetchOnMount: false,
          refetchOnReconnect: false,
          refetchOnWindowFocus: false,
        },
      },
      logger: { log: console.log, warn: console.warn, error: jest.fn() },
    });
    client.setQueryData(poolKey, previousPool);
    client.setQueryData(liquidityKey, 1000n);
    client.setQueryData(sqrtPriceKey, Q96);
    mockPoolRepository.getPoolDetailByPoolPath.mockResolvedValue(updatedPool);
    mockPoolRepository.getPoolLiquidity.mockResolvedValue("2000");
    mockPoolRepository.getPoolSqrtPriceX96.mockResolvedValue(2n * Q96);
  });

  afterEach(() => {
    cleanup();
    client.clear();
  });

  function wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client }, createElement(Provider, null, children));
  }

  function mountPool() {
    return renderHook(() => useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000" }), { wrapper });
  }

  async function invalidateInactivePool() {
    await Promise.all(
      [poolKey, liquidityKey, sqrtPriceKey].map(queryKey => client.invalidateQueries({ queryKey, exact: true })),
    );
  }

  it("uses the same bounded quote range after leaving a full-range position as on direct entry", () => {
    const full = { tickLower: -887220, tickUpper: 887220 };
    const bounded = { tickLower: 0, tickUpper: 120 };
    const useSelect = (options: typeof bounded) => useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000", options });
    const current = renderHook(useSelect, { wrapper, initialProps: full });
    expect(current.result.current.selectedFullRange).toBe(true);

    current.rerender(bounded);
    const direct = renderHook(useSelect, { wrapper, initialProps: bounded });
    expect(current.result.current.selectedFullRange).toBe(false);
    expect(current.result.current.minPrice).toBe(direct.result.current.minPrice);
    expect(current.result.current.maxPrice).toBe(direct.result.current.maxPrice);

    current.rerender(full);
    expect(current.result.current.selectedFullRange).toBe(true);
  });

  it("does not quote deposit availability for an invalid boundary price", () => {
    const { result } = mountPool();
    act(() => {
      result.current.setMinPosition(NaN);
      result.current.setMaxPosition(2);
    });
    expect(result.current.depositAvailability).toBeNull();
    expect(result.current.depositRatio).toBeNull();
  });

  it.each([
    ["below lower", 60, -1n, { base: true, quote: false }],
    ["at lower", 60, 0n, { base: true, quote: false }],
    ["above lower", 60, 1n, { base: true, quote: true }],
    ["inside", 90, 0n, { base: true, quote: true }],
    ["below upper", 120, -1n, { base: true, quote: true }],
    ["at upper", 120, 0n, { base: false, quote: true }],
    ["above upper", 120, 1n, { base: false, quote: true }],
  ])("handles %s the canonical [60, 120] range when reversed", (_, tick, offset, expected) => {
    client.setQueryData(poolKey, { ...previousPool, price: tickToPrice(tick), currentTick: tick });
    client.setQueryData(sqrtPriceKey, tickToSqrtPriceX96(tick) + offset);
    const options = { tickLower: 60, tickUpper: 120 };
    const { result } = renderHook(() => useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000", options }), { wrapper });

    expect(result.current.depositAvailability).toEqual(expected);
    if (!expected.base || !expected.quote) {
      expect(result.current.depositRatio).toBe(expected.base ? 100 : 0);
    }

    const { minPosition, maxPosition } = result.current;
    act(() => {
      result.current.setCompareToken(tokenB);
      result.current.setMinPosition(1 / maxPosition!);
      result.current.setMaxPosition(1 / minPosition!);
    });
    expect(result.current.depositAvailability).toEqual({ base: expected.quote, quote: expected.base });
    if (!expected.base || !expected.quote) {
      expect(result.current.depositRatio).toBe(expected.quote ? 100 : 0);
    }
  });

  it.each([
    [-887220, { base: true, quote: false }],
    [60, { base: true, quote: true }],
    [887220, { base: false, quote: true }],
  ])("preserves full-range availability at canonical tick %i in both orientations", (tick, expected) => {
    client.setQueryData(poolKey, { ...previousPool, price: tickToPrice(tick), currentTick: tick });
    client.setQueryData(sqrtPriceKey, tickToSqrtPriceX96(tick));
    const { result } = mountPool();
    act(() => result.current.selectFullRange());
    expect(result.current.selectedFullRange).toBe(true);
    expect(result.current.depositAvailability).toEqual(expected);

    act(() => result.current.setCompareToken(tokenB));
    expect(result.current.selectedFullRange).toBe(true);
    expect(result.current.depositAvailability).toEqual({ base: expected.quote, quote: expected.base });
  });

  it.each([60, null])("preserves creation availability with startTick %s when reversed", startTick => {
    const options = { tickLower: 60, tickUpper: 120 };
    const { result } = renderHook(
      () =>
        useSelectPool({
          tokenA,
          tokenB,
          feeTier: "FEE_3000",
          isCreate: true,
          startPrice: tickToPrice(60),
          startTick,
          options,
        }),
      { wrapper },
    );
    expect(result.current.depositAvailability).toEqual({ base: true, quote: false });
    expect(result.current.depositRatio).toBe(100);

    const { minPosition, maxPosition } = result.current;
    act(() => {
      result.current.setCompareToken(tokenB);
      result.current.setMinPosition(1 / maxPosition!);
      result.current.setMaxPosition(1 / minPosition!);
    });
    expect(result.current.depositAvailability).toEqual({ base: false, quote: true });
    expect(result.current.depositRatio).toBe(0);
    act(() => result.current.selectFullRange());
    expect(result.current.depositAvailability).toEqual({ base: true, quote: true });
  });

  it("reuses a fresh pool without unnecessary DB or RPC requests", async () => {
    const { result } = mountPool();
    await waitFor(() => expect(result.current.renderState()).toBe("DONE"));
    expect(result.current.currentPrice).toBe(1);
    expect(result.current.sqrtPriceX96).toBe(Q96);
    expect(result.current.orientedSqrtPriceX96).toBe(Q96);
    expect(mockPoolRepository.getPoolDetailByPoolPath).not.toHaveBeenCalled();
    expect(mockPoolRepository.getPoolLiquidity).not.toHaveBeenCalled();
    expect(mockPoolRepository.getPoolSqrtPriceX96).not.toHaveBeenCalled();
  });

  it("refetches an invalidated inactive pool on re-entry despite the App mount defaults", async () => {
    const initial = mountPool();
    await waitFor(() => expect(initial.result.current.renderState()).toBe("DONE"));
    initial.unmount();
    await invalidateInactivePool();

    const { result } = mountPool();
    act(() => {
      result.current.setMinPosition(0.5);
      result.current.setMaxPosition(2);
    });
    expect(result.current.currentPrice).toBeNull();
    expect(result.current.depositRatio).toBeNull();
    expect(result.current.sqrtPriceX96).toBeUndefined();
    expect(result.current.orientedSqrtPriceX96).toBeNull();
    expect(result.current.renderState()).toBe("LOADING");

    await waitFor(() => expect(result.current.currentPrice).toBe(4));
    expect(result.current.sqrtPriceX96).toBe(2n * Q96);
    expect(result.current.orientedSqrtPriceX96).toBe(2n * Q96);
    expect(result.current.liquidity).toBe(2000n);
    expect(result.current.depositRatio).toBe(0);
    expect(result.current.renderState()).toBe("DONE");
  });

  it.each([
    ["getPoolDetailByPoolPath", poolKey, updatedPool],
    ["getPoolLiquidity", liquidityKey, "2000"],
    ["getPoolSqrtPriceX96", sqrtPriceKey, 2n * Q96],
  ] as const)(
    "blocks old liquidity calculations when %s fails, then recovers after retry",
    async (method, key, value) => {
      await invalidateInactivePool();
      mockPoolRepository[method].mockRejectedValue(new Error("Pool request failed"));
      const { result } = mountPool();
      act(() => {
        result.current.setMinPosition(0.5);
        result.current.setMaxPosition(2);
      });

      await waitFor(() => expect(result.current.renderState()).toBe("NONE"));
      expect(result.current.currentPrice).toBeNull();
      expect(result.current.depositRatio).toBeNull();
      expect(result.current.sqrtPriceX96).toBeUndefined();
      expect(result.current.orientedSqrtPriceX96).toBeNull();
      expect(result.current.liquidity).toBeUndefined();

      mockPoolRepository[method].mockResolvedValue(value);
      await act(async () => {
        await client.refetchQueries({ queryKey: key, exact: true });
      });
      await waitFor(() => expect(result.current.renderState()).toBe("DONE"));
      expect(result.current.currentPrice).toBe(4);
      expect(result.current.depositRatio).toBe(0);
    },
  );

  it.each([
    ["missing pool", "getPoolDetailByPoolPath", null],
    ["invalid pool price", "getPoolDetailByPoolPath", { ...updatedPool, price: NaN }],
    ["zero square-root price", "getPoolSqrtPriceX96", 0n],
    ["negative square-root price", "getPoolSqrtPriceX96", -Q96],
  ] as const)("stops loading when a successful response contains %s", async (_, method, value) => {
    await invalidateInactivePool();
    mockPoolRepository[method].mockResolvedValue(value);
    const { result } = mountPool();

    await waitFor(() => expect(result.current.renderState()).toBe("NONE"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.currentPrice).toBeNull();
    expect(result.current.depositRatio).toBeNull();
  });

  it.each([false, true])(
    "keeps usable quotes visible only for non-invalidated background fetches (invalidated=%s)",
    async invalidated => {
      const pending = createDeferred<bigint>();
      const { result } = renderHook(
        () => ({
          pool: useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000" }),
          fetching: useIsFetching({ queryKey: sqrtPriceKey, exact: true }),
        }),
        { wrapper },
      );
      await waitFor(() => expect(result.current.pool.renderState()).toBe("DONE"));
      act(() => {
        result.current.pool.setMinPosition(0.5);
        result.current.pool.setMaxPosition(2);
      });
      const quotedRatio = result.current.pool.depositRatio;
      expect(quotedRatio).not.toBeNull();
      mockPoolRepository.getPoolSqrtPriceX96.mockReturnValue(pending.promise);

      let request: Promise<void>;
      act(() => {
        request = invalidated
          ? client.invalidateQueries({ queryKey: sqrtPriceKey, exact: true })
          : client.refetchQueries({ queryKey: sqrtPriceKey, exact: true });
      });
      await waitFor(() => expect(result.current.fetching).toBe(1));

      expect(result.current.pool.renderState()).toBe(invalidated ? "LOADING" : "DONE");
      expect(result.current.pool.currentPrice).toBe(invalidated ? null : 1);
      expect(result.current.pool.depositRatio).toBe(invalidated ? null : quotedRatio);
      expect(result.current.pool.orientedSqrtPriceX96).toBe(invalidated ? null : Q96);

      await act(async () => {
        pending.resolve(Q96);
        await request;
      });
      await waitFor(() => expect(result.current.fetching).toBe(0));
      expect(result.current.pool.renderState()).toBe("DONE");
      expect(result.current.pool.currentPrice).toBe(1);
      expect(result.current.pool.depositRatio).toBe(quotedRatio);
    },
  );

  it("inverts the display price without changing the on-chain square root price", async () => {
    client.setQueryData(poolKey, updatedPool);
    client.setQueryData(sqrtPriceKey, 2n * Q96);
    const { result } = mountPool();
    await waitFor(() => expect(result.current.currentPrice).toBe(4));
    act(() => result.current.setCompareToken(tokenB));
    expect(result.current.currentPrice).toBe(0.25);
    expect(result.current.sqrtPriceX96).toBe(2n * Q96);
    expect(result.current.orientedSqrtPriceX96).toBe(Q96 / 2n);
  });

  it("does not require existing pool state when creating a new pool", async () => {
    client.clear();
    const { result } = renderHook(
      () => useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000", isCreate: true, startPrice: 3 }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.renderState()).toBe("DONE");
    expect(result.current.currentPrice).toBe(3);
    expect(mockPoolRepository.getPoolDetailByPoolPath).not.toHaveBeenCalled();
  });
});
