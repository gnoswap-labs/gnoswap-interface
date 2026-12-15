import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { PropsWithChildren } from "react";

import { initialPool } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { useMakePoolPositions } from "@query/positions/use-make-pool-positions";
import { useGetPoolDetailByPath, useRefetchGetPoolDetailByPath } from "./use-get-pool-detail-by-path";
import { QUERY_KEY } from "@query/query-keys";

const mockGetPoolDetail = jest.fn();
let mockChainId = "chain-a";
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ currentChainId: mockChainId }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolDetailByPoolPath: mockGetPoolDetail } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePage: jest.fn() }) }));

afterEach(() => {
  mockGetPoolDetail.mockReset();
  mockChainId = "chain-a";
});

it("bounds a detail request started before a position observer joins the same query", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchInterval: false } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const request = Promise.withResolvers<never>();
  mockGetPoolDetail.mockReturnValue(request.promise);
  const detail = renderHook(() => useGetPoolDetailByPath("pool", { retry: false, refetchInterval: false }, false), { wrapper });
  const positions = renderHook(() => useMakePoolPositions([{ id: 1, poolPath: "pool" } as PositionModel], true), { wrapper });

  expect(mockGetPoolDetail).toHaveBeenCalledTimes(1);
  expect(mockGetPoolDetail).toHaveBeenCalledWith("pool", { signal: expect.any(AbortSignal), timeout: 15_000 });
  await act(async () => request.reject(new Error("transport timeout")));
  await waitFor(() => expect(positions.result.current.isError).toBe(true));
  expect(positions.result.current.isFetched).toBe(false);

  positions.unmount();
  detail.unmount();
  client.clear();
});

it("aborts a detail request when its last observer leaves", () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  mockGetPoolDetail.mockReturnValue(Promise.withResolvers<never>().promise);
  const detail = renderHook(() => useGetPoolDetailByPath("pool", { retry: false }, false), { wrapper });
  const signal: AbortSignal = mockGetPoolDetail.mock.calls[0][1].signal;
  expect(signal.aborted).toBe(false);
  detail.unmount();
  expect(signal.aborted).toBe(true);
  client.clear();
});

it("isolates missing pool details by chain while sharing and refetching the current chain's detail", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchInterval: false } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const missing = Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
  const pool = { ...initialPool, poolPath: "pool", fee: "3000" };
  const held = [{ id: 1, poolPath: "pool" } as PositionModel];
  mockGetPoolDetail.mockRejectedValueOnce(missing).mockResolvedValue(pool);

  const positions = renderHook(() => useMakePoolPositions(held, true), { wrapper });
  await waitFor(() => expect(positions.result.current.isMissing).toBe(true));
  expect(positions.result.current.data).toEqual([]);
  positions.rerender();
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(1);

  mockChainId = "chain-b";
  positions.rerender();
  const detail = renderHook(() => useGetPoolDetailByPath("pool", { retry: false, refetchInterval: false }, false), { wrapper });
  await waitFor(() => expect(positions.result.current.data.map(position => position.poolPath)).toEqual(["pool"]));
  expect(detail.result.current.data).toEqual(pool);
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(2);

  const refresh = renderHook(() => useRefetchGetPoolDetailByPath("pool"), { wrapper });
  await act(async () => { await refresh.result.current.refetch(); });
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(3);
  expect(client.getQueryState([QUERY_KEY.poolDetail, "chain-a", "pool"])?.error).toBe(missing);

  detail.unmount();
  refresh.unmount();
  mockChainId = "chain-a";
  positions.rerender();
  await waitFor(() => expect(positions.result.current.isMissing).toBe(true));
  expect(positions.result.current.data).toEqual([]);
  expect(mockGetPoolDetail).toHaveBeenCalledTimes(3);
  positions.unmount();
  client.clear();
});

it("does not automatically retry or poll a 404 from a direct pool detail observer", async () => {
  jest.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const missing = Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
  const pool = { ...initialPool, poolPath: "pool", fee: "3000" };
  mockGetPoolDetail.mockRejectedValueOnce(missing).mockResolvedValue(pool);
  const detail = renderHook(() => useGetPoolDetailByPath("pool", undefined, false), { wrapper });

  try {
    await waitFor(() => expect(detail.result.current.isError).toBe(true));
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(mockGetPoolDetail).toHaveBeenCalledTimes(1);
    detail.unmount();
    const remounted = renderHook(() => useGetPoolDetailByPath("pool", undefined, false), { wrapper });
    expect(remounted.result.current.isError).toBe(true);
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(mockGetPoolDetail).toHaveBeenCalledTimes(1);
    await act(async () => { await remounted.result.current.refetch(); });
    expect(mockGetPoolDetail).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(remounted.result.current.data).toEqual(pool));
    remounted.unmount();
  } finally {
    client.clear();
    jest.useRealTimers();
  }
});
