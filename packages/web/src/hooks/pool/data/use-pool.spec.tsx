import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { initialPool } from "@models/pool/pool-model";
import { usePool } from "./use-pool";

const mockGetPoolPage = jest.fn();
const mockGetPools = jest.fn();
const mockRefetchRPCPools = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage, getPools: mockGetPools } }),
}));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ getNextReferralAddress: jest.fn() }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ account: { address: "owner" } }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ tokens: [], isFetched: true }) }));
jest.mock("@query/pools", () => ({
  useGetPoolCreationFee: () => ({ data: 1 }),
  useGetRPCPoolsBy: () => ({ data: [], isLoading: false, refetch: mockRefetchRPCPools }),
}));

it("loads all pages for the selected token pair without requesting the full pool list", async () => {
  const pools = Array.from({ length: 121 }, (_, index) => ({ ...initialPool, poolPath: `pool-${index}` }));
  mockGetPoolPage.mockImplementation(async ({ page, limit }: { page: number; limit: number }) => ({
    items: pools.slice((page - 1) * limit, page * limit),
    totalCount: pools.length,
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const tokenA = { ...initialPool.tokenA, path: "token-a" };
  const tokenB = { ...initialPool.tokenB, path: "token-b" };
  const { result, unmount } = renderHook(() => usePool({ tokenA, tokenB, compareToken: tokenA }), { wrapper });

  await waitFor(() => expect(result.current.isFetchedPools).toBe(true));
  expect(result.current.pools.map(pool => pool.poolPath)).toEqual(pools.map(pool => pool.poolPath));
  expect(mockGetPoolPage).toHaveBeenCalledTimes(7);
  expect(mockGetPoolPage).toHaveBeenNthCalledWith(7, expect.objectContaining({
    page: 7, limit: 20, tokenPath: "token-a", tokenPathB: "token-b",
  }));
  expect(mockGetPools).not.toHaveBeenCalled();
  unmount();
  client.clear();
});
