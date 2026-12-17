import { act, renderHook } from "@testing-library/react";
import BigNumber from "bignumber.js";
import { createStore, Provider } from "jotai";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetPoolSqrtPriceX96 } from "@query/pools";
import { getAmountsForLiquidity } from "@utils/liquidity-utils";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { formatOtherPrice } from "@utils/new-number-utils";
import { makeDisplayTokenAmountString } from "@utils/token-utils";
import { useManagedPosition } from "./use-managed-position";
import { useDecreaseHandle } from "./use-decrease-handle";

jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => "token-a:token-b:3000", getPositionId: () => "1" }),
}));
jest.mock("./use-managed-position", () => ({ useManagedPosition: jest.fn() }));
jest.mock("./use-select-pool", () => ({
  useSelectPool: () => ({ depositRatio: null, feeBoost: null }),
}));
jest.mock("@query/pools", () => ({
  useGetPoolSqrtPriceX96: jest.fn(),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({
  useTokenAmountInput: () => ({ amount: "0" }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ tokenPrices: { "token-a": { usd: "0.0588" }, "token-b": { usd: "2" } } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: { address: "g1owner" }, loadingConnect: "done" }),
}));

const position: PoolPositionModel = {
  id: 1,
  lpTokenId: "1",
  poolPath: "token-a:token-b:3000",
  feeTier: "FEE_3000",
  staked: false,
  owner: "g1owner",
  tickLower: -100,
  tickUpper: 100,
  liquidity: 10000000000000n,
  tokenABalance: "196678919822",
  tokenBBalance: "813141175833",
  positionUsdValue: "0",
  unclaimedFeeAAmount: "1000000",
  unclaimedFeeBAmount: "2000000",
  apr: "0",
  stakedAt: "",
  rewards: [],
  claimedRewards: [],
  closed: false,
  totalClaimedUsd: "0",
  usdValue: 0,
  tokenUri: "",
  totalDailyRewardsUsd: "0",
  stakedUsdValue: "0",
  pool: {
    ...initialPool,
    fee: "3000",
    tokenA: { ...initialPool.tokenA, path: "token-a", priceID: "token-a", decimals: 6 },
    tokenB: { ...initialPool.tokenB, path: "token-b", priceID: "token-b", decimals: 6 },
  },
};

const refetchPosition = jest.fn();

function renderDecrease(selected: PoolPositionModel) {
  const store = createStore();
  (useManagedPosition as jest.Mock).mockReturnValue({ selectedPosition: selected, status: "ready", refetch: refetchPosition });
  const hook = renderHook(useDecreaseHandle, {
    wrapper: ({ children }: React.PropsWithChildren) => <Provider store={store}>{children}</Provider>,
  });
  return { ...hook, store };
}

describe("decrease position balance units", () => {
  beforeEach(() => {
    refetchPosition.mockReset().mockResolvedValue(undefined);
    (useGetPoolSqrtPriceX96 as jest.Mock).mockReturnValue({
      data: 2n ** 96n,
      isSuccess: true,
      isError: false,
      refetch: jest.fn(),
    });
  });

  it("quotes exact withdrawal amounts and USD using live price and rounded liquidity", () => {
    const currentSqrt = tickToSqrtPriceX96(50);
    (useGetPoolSqrtPriceX96 as jest.Mock).mockReturnValue({ data: currentSqrt, isSuccess: true });
    const oddLiquidity = { ...position, liquidity: 10000000000001n };
    const { result } = renderDecrease(oddLiquidity);
    const expected = getAmountsForLiquidity(
      currentSqrt,
      tickToSqrtPriceX96(position.tickLower),
      tickToSqrtPriceX96(position.tickUpper),
      oddLiquidity.liquidity / 2n,
    );
    const amountA = makeDisplayTokenAmountString(position.pool.tokenA, expected.amount0) ?? "0";
    const amountB = makeDisplayTokenAmountString(position.pool.tokenB, expected.amount1) ?? "0";
    expect(result.current.pooledTokenInfos).toMatchObject({
      poolAmountA: amountA,
      poolAmountB: amountB,
      poolAmountUSDA: formatOtherPrice(BigNumber(amountA).multipliedBy("0.0588"), { isKMB: false }),
      poolAmountUSDB: formatOtherPrice(BigNumber(amountB).multipliedBy("2"), { isKMB: false }),
    });
  });

  it("keeps the last valid quote visible after a background price refresh fails", () => {
    const { result, rerender } = renderDecrease(position);
    const quote = result.current.pooledTokenInfos;
    expect(quote).toEqual(expect.objectContaining({ poolAmountA: expect.stringMatching(/^[1-9]/) }));

    (useGetPoolSqrtPriceX96 as jest.Mock).mockReturnValue({
      data: 2n ** 96n,
      isSuccess: false,
      isError: true,
    });
    rerender();

    expect(result.current.positionStatus).toBe("ready");
    expect(result.current.pooledTokenInfos).toEqual(quote);
  });

  it("reports an unavailable quote and retries both position and pool price", async () => {
    const refetchPrice = jest.fn().mockResolvedValue(undefined);
    (useGetPoolSqrtPriceX96 as jest.Mock).mockReturnValue({
      data: undefined,
      isSuccess: false,
      isError: true,
      refetch: refetchPrice,
    });
    const { result } = renderDecrease(position);
    expect(result.current.positionStatus).toBe("error");
    expect(result.current.pooledTokenInfos).toBeNull();
    await act(async () => { await result.current.refetchPositions(); });
    expect(refetchPosition).toHaveBeenCalledTimes(1);
    expect(refetchPrice).toHaveBeenCalledTimes(1);
  });

  it.each([0n, -1n])("rejects an invalid sqrt price %s", price => {
    (useGetPoolSqrtPriceX96 as jest.Mock).mockReturnValue({ data: price, isSuccess: true });
    const { result } = renderDecrease(position);
    expect(result.current.positionStatus).toBe("error");
    expect(result.current.pooledTokenInfos).toBeNull();
  });

  it("normalizes raw balances from a query-loaded position", () => {
    const { result } = renderDecrease(position);
    expect(result.current.pooledTokenInfos).toMatchObject({
      tokenABalance: "196678.919822",
      tokenBBalance: "813141.175833",
      tokenARemainingAmount: "98339.459911",
      tokenBRemainingAmount: "406570.5879165",
      unClaimTokenAAmount: "1",
      unClaimTokenBAmount: "2",
    });
    expect(position.tokenABalance).toBe("196678919822");
    expect(position.tokenBBalance).toBe("813141175833");
  });

  it("retains every raw balance digit above 2^53", () => {
    const large = { ...position, tokenABalance: "9007199254740993" };
    const { result } = renderDecrease(large);
    expect(result.current.pooledTokenInfos?.tokenABalance).toBe("9007199254.740993");
    expect(result.current.pooledTokenInfos?.tokenARemainingAmount).toBe("4503599627.3704965");
  });

  it("uses each token's decimals and recomputes remaining balances when the withdrawal percentage changes", () => {
    const mixedDecimals = {
      ...position,
      tokenBBalance: "1234567890000000000",
      pool: { ...position.pool, tokenB: { ...position.pool.tokenB, decimals: 18 } },
    };
    const { result } = renderDecrease(mixedDecimals);
    expect(result.current.pooledTokenInfos?.tokenBBalance).toBe("1.23456789");
    expect(result.current.pooledTokenInfos?.tokenBRemainingAmount).toBe("0.617283945");

    act(() => result.current.setPercent(25));
    expect(result.current.pooledTokenInfos?.tokenARemainingAmount).toBe("147509.1898665");
    expect(result.current.pooledTokenInfos?.tokenBRemainingAmount).toBe("0.9259259175");

    act(() => result.current.setPercent(100));
    expect(result.current.pooledTokenInfos?.tokenARemainingAmount).toBe("0");
    expect(result.current.pooledTokenInfos?.tokenBRemainingAmount).toBe("0");
  });
});
