import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import { PoolPageParams } from "@repositories/pool/pool-repository";

import { useGetPoolPage } from "./use-get-pool-page";

const mockGetPoolPage = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage } }),
}));

it("separates address-specific pages and refetches them when the pools prefix is invalidated", async () => {
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockImplementation(async (params: PoolPageParams) => ({
    items: [{ ...initialPool, id: params.address, poolPath: params.address }],
    totalCount: 1,
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, rerender } = renderHook(
    ({ address }) => useGetPoolPage({ page: 1, limit: 3, address }, { refetchInterval: false }),
    { wrapper, initialProps: { address: "first" } },
  );

  await waitFor(() => expect(result.current.data?.items[0].id).toBe("first"));
  rerender({ address: "second" });
  await waitFor(() => expect(result.current.data?.items[0].id).toBe("second"));
  expect(mockGetPoolPage).toHaveBeenCalledTimes(2);
  await client.invalidateQueries({ queryKey: [QUERY_KEY.pools] });
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenCalledTimes(3));
  expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ address: "second" }));
});

it("refetches an invalidated inactive page when it is mounted again", async () => {
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockResolvedValueOnce({ items: [], totalCount: 0 });
  mockGetPoolPage.mockResolvedValueOnce({ items: [initialPool], totalCount: 1 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const page = () => useGetPoolPage({ page: 1, limit: 20 }, { refetchInterval: false });
  const first = renderHook(page, { wrapper });
  await waitFor(() => expect(first.result.current.data?.totalCount).toBe(0));
  first.unmount();
  await client.invalidateQueries({ queryKey: [QUERY_KEY.pools] });
  expect(mockGetPoolPage).toHaveBeenCalledTimes(1);

  const second = renderHook(page, { wrapper });
  await waitFor(() => expect(second.result.current.data?.totalCount).toBe(1));
  expect(mockGetPoolPage).toHaveBeenCalledTimes(2);
  second.unmount();
  client.clear();
});

it("refreshes an active pool page once per minute", async () => {
  jest.useFakeTimers();
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockResolvedValue({ items: [], totalCount: 0 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => useGetPoolPage({ page: 1, limit: 20 }), { wrapper });

  try {
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetPoolPage).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(59_000); });
    expect(mockGetPoolPage).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect(mockGetPoolPage).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    client.clear();
    jest.useRealTimers();
  }
});
