import { renderHook } from "@testing-library/react";

import { TokenModel } from "@models/token/token-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { usePositionsRewards } from "./use-positions-rewards";

const mockTokenA = { path: "token-a", priceID: "token-a", symbol: "A", decimals: 6 } as TokenModel;
const mockTokenB = { path: "token-b", priceID: "token-b", symbol: "B", decimals: 6 } as TokenModel;

jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: jest.fn(),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
const { useTokenData } = jest.requireMock("@hooks/token/data/use-token-data") as {
  useTokenData: jest.Mock;
};

describe("usePositionsRewards", () => {
  beforeEach(() => {
    useTokenData.mockReturnValue({
      tokens: [mockTokenA, mockTokenB],
      tokenPrices: { "token-a": { usd: "1" }, "token-b": { usd: "1" } },
    });
  });

  it("aggregates displayed position and reward amounts without losing adjacent units", () => {
    const positions = [
      {
        pool: { tokenA: mockTokenA, tokenB: mockTokenB },
        tokenABalance: "9007199254740992",
        tokenBBalance: "0",
        rewards: [{ rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" }, claimableAmount: "1", claimableUsd: "1" }],
      },
      {
        pool: { tokenA: mockTokenA, tokenB: mockTokenB },
        tokenABalance: "1",
        tokenBBalance: "0",
        rewards: [{ rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" }, claimableAmount: "2", claimableUsd: "2" }],
      },
    ] as unknown as PoolPositionModel[];

    const { result } = renderHook(() => usePositionsRewards({ positions }));
    expect(result.current.pooledTokenInfos[0].displayAmount).toBe("9,007,199,254,740,993");
    expect(result.current.unclaimedRewards[0].amount).toBe("3");
    expect(result.current.totalLiquidityUSD).toBe("$9,007,199,254,740,996");
  });

  it("uses the first pooled token when the second token price is invalid", () => {
    useTokenData.mockReturnValue({
      tokens: [mockTokenA, mockTokenB],
      tokenPrices: { "token-a": { usd: "2" }, "token-b": { usd: "NaN" } },
    });
    const positions = [
      {
        pool: { tokenA: mockTokenA, tokenB: mockTokenB },
        tokenABalance: "2",
        tokenBBalance: "4",
        rewards: [],
      },
    ] as unknown as PoolPositionModel[];

    const { result } = renderHook(() => usePositionsRewards({ positions }));

    expect(result.current.pooledTokenInfos[0].amountUSD).toBe("$4");
    expect(result.current.pooledTokenInfos[1].amountUSD).toBe("-");
    expect(result.current.pooledTokenInfos[1].rawAmountUsd).toBeNull();
    expect(result.current.totalLiquidityUSD).toBe("$4");
  });

  it("retains decimal precision when adding a fallback reward value", () => {
    useTokenData.mockReturnValue({
      tokens: [mockTokenA, mockTokenB],
      tokenPrices: { "token-a": { usd: "0.1" }, "token-b": { usd: "1" } },
    });
    const positions = [
      {
        pool: { tokenA: mockTokenA, tokenB: mockTokenB },
        tokenABalance: "0",
        tokenBBalance: "0",
        rewards: [
          {
            rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" },
            claimableAmount: "9007199254740993.000000000000000001",
            claimableUsd: "0",
          },
          {
            rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" },
            claimableAmount: "1",
            claimableUsd: "0.01",
          },
        ],
      },
    ] as unknown as PoolPositionModel[];

    const { result } = renderHook(() => usePositionsRewards({ positions }));

    expect(result.current.unclaimedRewards[0].rawAmountUsd).toBe("900719925474099.3100000000000000001");
    expect(result.current.totalLiquidityUSD).toBe("$900,719,925,474,099.31");
  });

  it.each([undefined, null, "", "not-a-price", "NaN", "Infinity", "-Infinity", "-1", NaN, Infinity, -1])(
    "ignores an unavailable or invalid price (%s) without losing valid pooled and reward values",
    price => {
      useTokenData.mockReturnValue({
        tokens: [mockTokenA, mockTokenB],
        tokenPrices: {
          ...(price === undefined ? {} : { "token-a": { usd: price } }),
          "token-b": { usd: "3" },
        },
      });
      const positions = [
        {
          pool: { tokenA: mockTokenA, tokenB: mockTokenB },
          tokenABalance: "2",
          tokenBBalance: "4",
          rewards: [
            { rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" }, claimableAmount: "2", claimableUsd: "7" },
            { rewardToken: { ...mockTokenA, rewardType: "SWAP_FEE" }, claimableAmount: "2", claimableUsd: "5" },
            { rewardToken: { ...mockTokenB, rewardType: "INTERNAL_REWARD" }, claimableAmount: "2", claimableUsd: "0" },
          ],
        },
        {
          pool: { tokenA: mockTokenA, tokenB: mockTokenB },
          tokenABalance: "0",
          tokenBBalance: "0",
          rewards: [
            { rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" }, claimableAmount: "1", claimableUsd: "0" },
            { rewardToken: { ...mockTokenA, rewardType: "SWAP_FEE" }, claimableAmount: "1", claimableUsd: "0" },
          ],
        },
      ] as unknown as PoolPositionModel[];

      const { result } = renderHook(() => usePositionsRewards({ positions }));

      expect(result.current.pooledTokenInfos[0].amountUSD).toBe("-");
      expect(result.current.pooledTokenInfos[0].rawAmountUsd).toBeNull();
      expect(result.current.pooledTokenInfos[1].rawAmountUsd).toBe("12");
      expect(result.current.unclaimedRewards.map(reward => reward.rawAmountUsd)).toEqual(["7", "6"]);
      expect(result.current.unclaimedFees[0].rawAmountUsd).toBe("5");
      expect(result.current.totalLiquidityUSD).toBe("$25");
    },
  );

  it.each([
    ["0", "$0", "0"],
    [0, "$0", "0"],
    [undefined, "-", null],
  ])("distinguishes a zero price from a missing price", (price, displayUsd, rawUsd) => {
    useTokenData.mockReturnValue({
      tokens: [mockTokenA, mockTokenB],
      tokenPrices: {
        ...(price === undefined ? {} : { "token-a": { usd: price } }),
        "token-b": { usd: "3" },
      },
    });
    const positions = [
      {
        pool: { tokenA: mockTokenA, tokenB: mockTokenB },
        tokenABalance: "2",
        tokenBBalance: "4",
        rewards: [
          { rewardToken: { ...mockTokenA, rewardType: "INTERNAL_REWARD" }, claimableAmount: "2", claimableUsd: "0" },
          { rewardToken: { ...mockTokenA, rewardType: "SWAP_FEE" }, claimableAmount: "1", claimableUsd: "0" },
        ],
      },
    ] as unknown as PoolPositionModel[];

    const { result } = renderHook(() => usePositionsRewards({ positions }));

    expect(result.current.pooledTokenInfos[0].amountUSD).toBe(displayUsd);
    expect(result.current.pooledTokenInfos[0].rawAmountUsd).toBe(rawUsd);
    expect(result.current.unclaimedRewards[0].amountUSD).toBe("-");
    expect(result.current.unclaimedRewards[0].rawAmountUsd).toBe(rawUsd);
    expect(result.current.unclaimedFees[0].rawAmountUsd).toBe(rawUsd);
    expect(result.current.totalLiquidityUSD).toBe("$12");
  });
});
