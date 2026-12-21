import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { usePositionData } from "@hooks/pool/data/use-position-data";
import { initialPool } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { useGetPositionsByAddress } from "@query/positions";

const mockGetPoolDetail = jest.fn();
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ currentChainId: "chain-a", connected: true, account: { address: "owner" } }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolDetailByPoolPath: mockGetPoolDetail } }),
}));
jest.mock("@query/positions", () => ({
  useGetPositionsByAddress: jest.fn(),
  useMakePoolPositions: jest.requireActual("@query/positions/use-make-pool-positions").useMakePoolPositions,
}));

it("exposes healthy rows only to partial-data views and restores complete data after retry", async () => {
  const positions = [{ id: 1, poolPath: "unavailable" }, { id: 2, poolPath: "healthy" }] as PositionModel[];
  (useGetPositionsByAddress as jest.Mock).mockReturnValue({
    data: { positions, totalCount: 2 },
    isFetched: true,
    refetch: jest.fn(),
  });
  let failing = true;
  mockGetPoolDetail.mockImplementation(async (poolPath: string) => {
    if (failing && poolPath === "unavailable") throw new Error("timeout");
    return { ...initialPool, poolPath, fee: "3000" };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => ({
    partial: usePositionData({ allowPartialPoolDetails: true }),
    complete: usePositionData(),
  }), { wrapper });

  try {
    await waitFor(() => {
      expect(result.current.partial.isError).toBe(true);
      expect(result.current.partial.positions.map(position => position.poolPath)).toEqual(["healthy"]);
    });
    expect(result.current.partial.isPositionDataAvailable).toBe(false);
    expect(result.current.partial.availableStake).toBe(false);
    expect(result.current.partial.getPositions()).toEqual([]);
    expect(result.current.complete.positions).toEqual([]);

    failing = false;
    await act(async () => { await result.current.partial.refetch(); });
    await waitFor(() => {
      expect(result.current.partial.isError).toBe(false);
      expect(result.current.partial.positions.map(position => position.poolPath)).toEqual(["unavailable", "healthy"]);
      expect(result.current.complete.getPositions().map(position => position.poolPath)).toEqual(["unavailable", "healthy"]);
    });
  } finally {
    unmount();
    client.clear();
  }
});
