import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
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
