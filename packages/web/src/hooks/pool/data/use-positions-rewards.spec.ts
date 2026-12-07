import { renderHook } from "@testing-library/react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { usePositionsRewards } from "./use-positions-rewards";

jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ tokens: [], tokenPrices: {} }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({}) }));

it("preserves token B precision when token A has fewer decimals", () => {
  const position: Pick<PoolPositionModel, "pool" | "tokenABalance" | "tokenBBalance" | "rewards"> = {
    pool: {
      ...initialPool,
      tokenA: { ...initialPool.tokenA, decimals: 6 },
      tokenB: { ...initialPool.tokenB, decimals: 18 },
    },
    tokenABalance: "1",
    tokenBBalance: "1.12345678",
    rewards: [],
  };

  const { result } = renderHook(() => usePositionsRewards({ positions: [position as PoolPositionModel] }));

  expect(result.current.pooledTokenInfos[1].displayAmount).toBe("1.12345678");
});
