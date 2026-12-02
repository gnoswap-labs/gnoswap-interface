import { renderHook } from "@testing-library/react";

import { TokenModel } from "@models/token/token-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { usePositionsRewards } from "./use-positions-rewards";

const mockTokenA = { path: "token-a", priceID: "token-a", symbol: "A", decimals: 6 } as TokenModel;
const mockTokenB = { path: "token-b", priceID: "token-b", symbol: "B", decimals: 6 } as TokenModel;

jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [mockTokenA, mockTokenB],
    tokenPrices: { "token-a": { usd: "1" }, "token-b": { usd: "1" } },
  }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));

describe("usePositionsRewards", () => {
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
});
