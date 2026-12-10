import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { PropsWithChildren } from "react";

import { PositionModel } from "@models/position/position-model";
import { useMakePoolPositions } from "@query/positions/use-make-pool-positions";
import { useGetPoolDetailByPath } from "./use-get-pool-detail-by-path";

const mockGetPoolDetail = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolDetailByPoolPath: mockGetPoolDetail } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePage: jest.fn() }) }));

afterEach(() => mockGetPoolDetail.mockReset());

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
