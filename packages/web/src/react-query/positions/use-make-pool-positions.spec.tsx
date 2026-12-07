import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { initialPool, PoolModel } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { useMakePoolPositions } from "./use-make-pool-positions";

const mockGetPoolDetail = jest.fn();
const mockGetPools = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    poolRepository: { getPoolDetailByPoolPath: mockGetPoolDetail, getPools: mockGetPools },
  }),
}));

const makePool = (poolPath: string): PoolModel => ({ ...initialPool, poolPath, fee: "3000" });
const makePosition = (id: number, poolPath: string): PositionModel => ({ id, poolPath } as PositionModel);
let client: QueryClient;

const Providers = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  mockGetPoolDetail.mockImplementation(async (path: string) => makePool(path));
});

afterEach(() => client.clear());

it("joins each held path once, including a pool beyond the first page, and reuses the detail cache", async () => {
  client.setQueryData([QUERY_KEY.poolDetail, "cached"], makePool("cached"));
  const positions = [makePosition(1, "pool-101"), makePosition(2, "pool-101"), makePosition(3, "cached")];
  const { result } = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });

  await waitFor(() => expect(result.current.isFetched).toBe(true));
  expect(result.current.data.map(position => position.pool.poolPath)).toEqual(["pool-101", "pool-101", "cached"]);
  expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "pool-101")).toHaveLength(1);
  expect(mockGetPools).not.toHaveBeenCalled();
});

it("does not expose an incomplete result when a detail fails, and can retry it", async () => {
  mockGetPoolDetail.mockImplementation(async (path: string) => {
    if (path === "pool-101") throw new Error("unavailable");
    return makePool(path);
  });
  const positions = [makePosition(1, "pool-101"), makePosition(2, "other")];
  const { result } = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.isLoading).toBe(false);
  expect(result.current.isFetched).toBe(false);
  expect(result.current.data).toEqual([]);

  mockGetPoolDetail.mockImplementation(async (path: string) => makePool(path));
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.isFetched).toBe(true));
  expect(result.current.data.map(position => position.poolPath)).toEqual(["pool-101", "other"]);
});

it("bounds concurrent detail requests for a large mixed-pool selection", async () => {
  const pending: Array<() => void> = [];
  let active = 0;
  let maxActive = 0;
  mockGetPoolDetail.mockImplementation((path: string) => {
    active++;
    maxActive = Math.max(maxActive, active);
    const { promise, resolve } = Promise.withResolvers<PoolModel>();
    pending.push(() => resolve(makePool(path)));
    return promise.finally(() => { active--; });
  });
  const positions = Array.from({ length: 20 }, (_, index) => makePosition(index, `pool-${index}`));
  positions.push(makePosition(20, "pool-0"));
  const { result } = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });

  await waitFor(() => expect(mockGetPoolDetail).toHaveBeenCalledTimes(8));
  await act(async () => { pending.splice(0).forEach(resolve => resolve()); });
  await waitFor(() => expect(mockGetPoolDetail).toHaveBeenCalledTimes(16));
  await act(async () => { pending.splice(0).forEach(resolve => resolve()); });
  await waitFor(() => expect(mockGetPoolDetail).toHaveBeenCalledTimes(20));
  await act(async () => { pending.splice(0).forEach(resolve => resolve()); });
  await waitFor(() => expect(result.current.isFetched).toBe(true));
  expect(result.current.data).toHaveLength(21);
  expect(maxActive).toBeLessThanOrEqual(8);
  expect(mockGetPools).not.toHaveBeenCalled();
});

it("cancels queued detail lookups when their positions leave the view", async () => {
  const pending: Array<() => void> = [];
  mockGetPoolDetail.mockImplementation((path: string) => {
    const { promise, resolve } = Promise.withResolvers<PoolModel>();
    pending.push(() => resolve(makePool(path)));
    return promise;
  });
  const positions = Array.from({ length: 12 }, (_, index) => makePosition(index, `pool-${index}`));
  const { rerender } = renderHook(
    ({ currentPositions }) => useMakePoolPositions(currentPositions, true),
    { wrapper: Providers, initialProps: { currentPositions: positions } },
  );

  await waitFor(() => expect(mockGetPoolDetail).toHaveBeenCalledTimes(8));
  rerender({ currentPositions: [] });
  await act(async () => { pending.splice(0).forEach(resolve => resolve()); });
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(8);
});
