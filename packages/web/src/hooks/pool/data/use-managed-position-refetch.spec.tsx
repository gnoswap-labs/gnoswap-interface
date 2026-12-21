import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useManagedPosition } from "./use-managed-position";

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: mockPositionRepository, poolRepository: mockPoolRepository }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ currentChainId: "test-chain" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePage: jest.fn() }) }));

const poolPath = "token-a:token-b:3000";
const pool = {
  ...initialPool,
  poolPath,
  fee: "3000",
  tokenA: { ...initialPool.tokenA, path: "token-a" },
  tokenB: { ...initialPool.tokenB, path: "token-b" },
};
const position = (id: string): PoolPositionModel => ({
  id: Number(id), lpTokenId: id, poolPath, pool, feeTier: "FEE_3000", owner: "g1owner", staked: false,
  tickLower: -100, tickUpper: 100, liquidity: 10000000000000n,
  tokenABalance: "100", tokenBBalance: "200", unclaimedFeeAAmount: "0", unclaimedFeeBAmount: "0",
  positionUsdValue: "0", apr: "0", stakedAt: "", rewards: [], claimedRewards: [], closed: false,
  totalClaimedUsd: "0", usdValue: 0, tokenUri: "", totalDailyRewardsUsd: "0", stakedUsdValue: "0",
});
const mockPositionRepository = { getPositionById: jest.fn() };
const mockPoolRepository = { getPoolDetailByPoolPath: jest.fn() };
let client: QueryClient;

beforeEach(() => {
  mockPositionRepository.getPositionById.mockReset().mockImplementation(async (id: string) => position(id));
  mockPoolRepository.getPoolDetailByPoolPath.mockReset().mockResolvedValue(pool);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
});
afterEach(() => client.clear());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

it("retains an authorized position during a background refetch and applies the result", async () => {
  let resolveRefetch!: (value: PoolPositionModel) => void;
  const view = renderHook(() => useManagedPosition("21", poolPath, "g1owner", true), { wrapper });
  await waitFor(() => expect(view.result.current.status).toBe("ready"));

  mockPositionRepository.getPositionById.mockImplementationOnce(() => new Promise(resolve => { resolveRefetch = resolve; }));
  let refetch!: Promise<void>;
  act(() => { refetch = view.result.current.refetch(); });
  await waitFor(() => expect(mockPositionRepository.getPositionById).toHaveBeenCalledTimes(2));
  expect(view.result.current.status).toBe("ready");
  expect(view.result.current.selectedPosition?.lpTokenId).toBe("21");

  await act(async () => {
    resolveRefetch({ ...position("21"), owner: "g1other" });
    await refetch;
  });
  await waitFor(() => expect(view.result.current.status).toBe("not-owner"));
  expect(view.result.current.selectedPosition).toBeNull();
});

it("does not expose an old position on an ID or authorization change while a request is pending", async () => {
  let resolveNew!: (value: PoolPositionModel) => void;
  mockPositionRepository.getPositionById.mockImplementation((id: string) => id === "22"
    ? new Promise<PoolPositionModel>(resolve => { resolveNew = resolve; })
    : Promise.resolve(position(id)));
  const view = renderHook(({ id, address, path }) => useManagedPosition(id, path, address, true), {
    wrapper,
    initialProps: { id: "21", address: "g1owner", path: poolPath },
  });
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  view.rerender({ id: "21", address: "g1other", path: poolPath });
  expect(view.result.current.status).toBe("not-owner");
  expect(view.result.current.selectedPosition).toBeNull();
  view.rerender({ id: "21", address: "", path: poolPath });
  expect(view.result.current.status).toBe("loading");
  expect(view.result.current.selectedPosition).toBeNull();
  view.rerender({ id: "21", address: "g1owner", path: "another-pool" });
  expect(view.result.current.status).toBe("wrong-pool");
  expect(view.result.current.selectedPosition).toBeNull();
  view.rerender({ id: "22", address: "g1owner", path: poolPath });
  expect(view.result.current.status).toBe("loading");
  expect(view.result.current.selectedPosition).toBeNull();
  await waitFor(() => expect(mockPositionRepository.getPositionById).toHaveBeenCalledWith("22"));
  await act(async () => { resolveNew(position("22")); });
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  expect(view.result.current.selectedPosition?.lpTokenId).toBe("22");
});
