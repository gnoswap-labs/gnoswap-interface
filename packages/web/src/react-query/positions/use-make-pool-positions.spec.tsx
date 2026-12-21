import { createServer } from "http";
import type { AddressInfo } from "net";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { AxiosClient } from "@common/clients/network-client/axios-client";
import { initialPool, PoolModel } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { PoolRepositoryImpl } from "@repositories/pool/pool-repository-impl";
import { QUERY_KEY } from "@query/query-keys";
import { useMakePoolPositions } from "./use-make-pool-positions";

const mockGetPoolDetail = jest.fn();
const mockGetPools = jest.fn();
let mockChainId = "chain-a";
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ currentChainId: mockChainId }) }));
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
  mockChainId = "chain-a";
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  mockGetPoolDetail.mockImplementation(async (path: string) => makePool(path));
});

afterEach(() => client.clear());

it("joins each held path once, including a pool beyond the first page, and reuses the detail cache", async () => {
  client.setQueryData([QUERY_KEY.poolDetail, "chain-a", "cached"], makePool("cached"));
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

it("omits only missing pools and does not poll their permanent 404s", async () => {
  jest.useFakeTimers();
  mockGetPoolDetail.mockImplementation(async (path: string) => {
    if (path === "missing") {
      throw Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
    }
    return makePool(path);
  });
  const { result, rerender, unmount } = renderHook(
    ({ retryMissing }) => useMakePoolPositions([makePosition(1, "missing"), makePosition(2, "healthy")], true, retryMissing),
    { wrapper: Providers, initialProps: { retryMissing: false } },
  );

  try {
    await waitFor(() => expect(result.current.isFetched).toBe(true));
    expect(result.current.isError).toBe(false);
    expect(result.current.data.map(position => position.poolPath)).toEqual(["healthy"]);
    await act(async () => { await jest.advanceTimersByTimeAsync(121_000); });
    expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(1);
    rerender({ retryMissing: true });
    await waitFor(() => expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(2));
    await waitFor(() => expect(result.current.isFetched).toBe(true));
    rerender({ retryMissing: false });
    await act(async () => { await jest.advanceTimersByTimeAsync(121_000); });
    expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(2);
    expect(result.current.isMissing).toBe(true);
    await act(async () => { await result.current.refetch(true); });
    expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(3);
    await act(async () => { await jest.advanceTimersByTimeAsync(121_000); });
    expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(3);
    mockGetPoolDetail.mockImplementation(async (path: string) => makePool(path));
    await act(async () => { await result.current.refetch(true); });
    await waitFor(() => expect(result.current.isMissing).toBe(false));
    expect(result.current.data.map(position => position.poolPath)).toEqual(["missing", "healthy"]);
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it("keeps cached rows on a background failure and retries without changing refetch identity", async () => {
  const initial = [makePosition(1, "pool")];
  const { result, rerender } = renderHook(
    ({ positions }) => useMakePoolPositions(positions, true),
    { wrapper: Providers, initialProps: { positions: initial } },
  );
  const refetch = result.current.refetch;
  await waitFor(() => expect(result.current.isFetched).toBe(true));
  rerender({ positions: [...initial] });
  expect(result.current.refetch).toBe(refetch);

  mockGetPoolDetail.mockRejectedValueOnce(new Error("background failure"));
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.poolDetail, "chain-a", "pool"], exact: true }); });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.isFetched).toBe(true);
  expect(result.current.data.map(position => position.poolPath)).toEqual(["pool"]);

  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.isError).toBe(false));
  expect(result.current.data.map(position => position.poolPath)).toEqual(["pool"]);
});

it("retries transient failures without re-requesting an already missing pool", async () => {
  mockGetPoolDetail.mockImplementation(async (path: string) => {
    if (path === "missing") {
      throw Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
    }
    if (path === "temporary") throw new Error("unavailable");
    return makePool(path);
  });
  const positions = [makePosition(1, "missing"), makePosition(2, "temporary"), makePosition(3, "healthy")];
  const { result } = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.isFetched).toBe(false);
  expect(result.current.data).toEqual([]);

  mockGetPoolDetail.mockImplementation(async (path: string) => makePool(path));
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.isFetched).toBe(true));
  expect(result.current.data.map(position => position.poolPath)).toEqual(["temporary", "healthy"]);
  expect(mockGetPoolDetail.mock.calls.filter(([path]) => path === "missing")).toHaveLength(1);
});

it("retries a transient error when the same pool is requested again", async () => {
  mockGetPoolDetail.mockRejectedValueOnce(new Error("temporary failure"));
  const positions = [makePosition(1, "pool")];
  const first = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });
  await waitFor(() => expect(first.result.current.isError).toBe(true));
  first.unmount();

  const second = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });
  await waitFor(() => expect(second.result.current.isFetched).toBe(true));
  expect(second.result.current.data.map(position => position.poolPath)).toEqual(["pool"]);
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(2);
});

it("does not retry a missing pool when the same selection is mounted again", async () => {
  mockGetPoolDetail.mockRejectedValue(
    Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } }),
  );
  const positions = [makePosition(1, "missing")];
  const first = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });
  await waitFor(() => expect(first.result.current.isFetched).toBe(true));
  first.unmount();

  const second = renderHook(() => useMakePoolPositions(positions, true), { wrapper: Providers });
  expect(second.result.current.isFetched).toBe(true);
  expect(second.result.current.isError).toBe(false);
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(1);
});

it("does not reuse joined rows when the requested pool scope changes", async () => {
  const deferred = Promise.withResolvers<PoolModel>();
  mockGetPoolDetail.mockImplementation((path: string) => path === "new" ? deferred.promise : Promise.resolve(makePool(path)));
  const { result, rerender } = renderHook(
    ({ positions }) => useMakePoolPositions(positions, true),
    { wrapper: Providers, initialProps: { positions: [makePosition(1, "old")] } },
  );
  await waitFor(() => expect(result.current.data.map(position => position.poolPath)).toEqual(["old"]));
  rerender({ positions: [makePosition(2, "new")] });
  expect(result.current.data).toEqual([]);
  expect(result.current.isFetched).toBe(false);
  await act(async () => { deferred.resolve(makePool("new")); });
  await waitFor(() => expect(result.current.data.map(position => position.poolPath)).toEqual(["new"]));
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

it("aborts abandoned requests without reusing their permits before the transports settle", async () => {
  const requests: Array<{ path: string; signal?: AbortSignal; timeout?: number; settle: () => void }> = [];
  let active = 0;
  let maxActive = 0;
  mockGetPoolDetail.mockImplementation((path: string, options?: { signal?: AbortSignal; timeout?: number }) => {
    active++;
    maxActive = Math.max(maxActive, active);
    const { promise, resolve, reject } = Promise.withResolvers<PoolModel>();
    requests.push({
      path,
      ...options,
      settle: () => options?.signal?.aborted ? reject(new Error("aborted")) : resolve(makePool(path)),
    });
    return promise.finally(() => { active--; });
  });
  const oldPositions = Array.from({ length: 12 }, (_, index) => makePosition(index, `old-${index}`));
  const nextPositions = Array.from({ length: 9 }, (_, index) => makePosition(index, `next-${index}`));
  const { rerender, result, unmount } = renderHook(
    ({ currentPositions }) => useMakePoolPositions(currentPositions, true),
    { wrapper: Providers, initialProps: { currentPositions: oldPositions } },
  );

  try {
    await waitFor(() => expect(requests).toHaveLength(8));
    expect(requests.every(({ timeout }) => timeout !== undefined && Number.isFinite(timeout) && timeout > 0)).toBe(true);
    rerender({ currentPositions: nextPositions });
    await waitFor(() => expect(requests.every(({ signal }) => signal?.aborted)).toBe(true));
    expect(requests).toHaveLength(8);

    await act(async () => { requests[0].settle(); });
    await waitFor(() => expect(requests).toHaveLength(9));
    expect(requests[8].path).toBe("next-0");
    await act(async () => { requests.slice(1, 8).forEach(request => request.settle()); });
    await waitFor(() => expect(requests).toHaveLength(16));
    await act(async () => { requests[8].settle(); });
    await waitFor(() => expect(requests).toHaveLength(17));
    await act(async () => { requests.slice(9).forEach(request => request.settle()); });
    await waitFor(() => expect(result.current.isFetched).toBe(true));
    expect(result.current.data.map(position => position.pool.poolPath)).toEqual(
      nextPositions.map(position => position.poolPath),
    );
    expect(requests.filter(({ path }) => path.startsWith("old-"))).toHaveLength(8);
    expect(maxActive).toBeLessThanOrEqual(8);
  } finally {
    unmount();
    await act(async () => { requests.forEach(request => request.settle()); });
  }
});

it("aborts real HTTP requests on navigation and times out stalled detail transports", async () => {
  const started: string[] = [];
  const closed: string[] = [];
  const server = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "content-type");
    response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    const path = decodeURIComponent(request.url!.slice("/pools/".length));
    started.push(path);
    if (path.startsWith("old-") || path === "timeout") {
      response.on("close", () => { closed.push(path); });
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: makePool(path) }));
  });
  const listening = Promise.withResolvers<void>();
  server.once("error", listening.reject).listen(0, "127.0.0.1", listening.resolve);
  await listening.promise;
  const address = server.address() as AddressInfo;
  const repository = new PoolRepositoryImpl(new AxiosClient(`http://127.0.0.1:${address.port}`), null, null);
  mockGetPoolDetail.mockImplementation(repository.getPoolDetailByPoolPath);
  let unmount: (() => void) | undefined;

  try {
    const positions = Array.from({ length: 12 }, (_, index) => makePosition(index, `old-${index}`));
    const hook = renderHook(
      ({ currentPositions }) => useMakePoolPositions(currentPositions, true),
      { wrapper: Providers, initialProps: { currentPositions: positions } },
    );
    unmount = hook.unmount;
    await waitFor(() => expect(started).toHaveLength(8));
    hook.rerender({ currentPositions: [makePosition(20, "next")] });
    await waitFor(() => expect(closed.filter(path => path.startsWith("old-"))).toHaveLength(8));
    await waitFor(() => expect(hook.result.current.data.map(position => position.pool.poolPath)).toEqual(["next"]));
    expect(started.filter(path => path.startsWith("old-"))).toHaveLength(8);

    await expect(repository.getPoolDetailByPoolPath("timeout", { timeout: 250 })).rejects.toMatchObject({
      code: "ECONNABORTED",
    });
    await waitFor(() => expect(closed).toContain("timeout"));
  } finally {
    unmount?.();
    server.closeAllConnections();
    const closing = Promise.withResolvers<void>();
    server.close(error => error ? closing.reject(error) : closing.resolve());
    await closing.promise;
  }
});
