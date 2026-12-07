import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { GetPositionsByAddressResult } from "@repositories/position/response";
import { confirmedPositionRemovalsKey } from "@utils/position-removal-cache";

import { useGetPositionsByAddress } from "./use-get-positions-by-address";

const getPositionsByAddress = jest.fn();
const getAllPositionsByAddress = jest.fn();
const getPositionById = jest.fn();
const wallet = { currentChainId: "gnoland1", availNetwork: true };

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { getPositionsByAddress, getAllPositionsByAddress, getPositionById } }),
}));

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => wallet,
}));

const address = "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const renderPositions = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(viewedAddress => useGetPositionsByAddress({ address: viewedAddress }, { refetchInterval: false }), {
    wrapper,
    initialProps: address,
  });
};

describe("useGetPositionsByAddress", () => {
  beforeEach(() => {
    getPositionsByAddress.mockReset();
    getAllPositionsByAddress.mockReset();
    getPositionById.mockReset();
    wallet.currentChainId = "gnoland1";
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("reports an initial request failure instead of claiming the address has no positions", async () => {
    const error = new Error("connection failed");
    getPositionsByAddress.mockRejectedValue(error);
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const { result } = renderPositions();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("Failed to fetch positions:", error);
  });

  it("keeps a loaded result when a background refresh fails", async () => {
    const loaded = { positions: [{ id: 42 }], totalCount: 1 } as GetPositionsByAddressResult;
    getPositionsByAddress.mockResolvedValueOnce(loaded).mockRejectedValueOnce(new Error("connection failed"));

    const { result } = renderPositions();
    await waitFor(() => expect(result.current.data).toEqual(loaded));
    expect(result.current.isError).toBe(false);

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isRefetchError).toBe(true);
    expect(result.current.data).toEqual(loaded);
  });

  it.each(["recipient", "chain"])(
    "does not show another %s's list totals while its replacement loads or fails",
    async scope => {
      const loaded = {
        positions: [{ id: 42, totalClaimedUsd: "24" }],
        totalCount: 1,
      } as GetPositionsByAddressResult;
      getPositionsByAddress.mockResolvedValueOnce(loaded);
      const { result, rerender } = renderPositions();
      await waitFor(() => expect(result.current.data?.positions[0].totalClaimedUsd).toBe("24"));
      const pendingLookup = Promise.withResolvers<GetPositionsByAddressResult>();
      getPositionsByAddress.mockReturnValue(pendingLookup.promise);
      if (scope === "chain") wallet.currentChainId = "another-chain";
      rerender(scope === "recipient" ? "g1another" : address);
      expect(result.current.data).toBeUndefined();
      expect(result.current.isInitialLoading).toBe(true);
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      await act(async () => {
        pendingLookup.reject(new Error("history offline"));
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
    },
  );

  it("keeps filtered and unfiltered cache identities separate, including false", async () => {
    getPositionsByAddress.mockImplementation(async (_address, options) => ({
      positions: [],
      totalCount: options.unstakedOnly === true ? 1 : 2,
    }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      (unstakedOnly: boolean | undefined) => useGetPositionsByAddress({ address, unstakedOnly }, { refetchInterval: false }),
      { wrapper, initialProps: undefined },
    );
    await waitFor(() => expect(result.current.data?.totalCount).toBe(2));
    rerender(true);
    await waitFor(() => expect(result.current.data?.totalCount).toBe(1));
    rerender(false);
    await waitFor(() => expect(result.current.data?.totalCount).toBe(2));
    expect(getPositionsByAddress).toHaveBeenCalledTimes(3);
    expect(getPositionsByAddress).toHaveBeenLastCalledWith(address, expect.objectContaining({ unstakedOnly: false }));
  });

  it("uses position detail to reconcile an indexed removal missing from a filtered result", async () => {
    const removed = { lpTokenId: "42", poolPath: "pool", liquidity: 10n, closed: false, staked: false };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [{ txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 }]);
    getAllPositionsByAddress.mockResolvedValue({ positions: [], totalCount: 0 });
    getPositionById.mockResolvedValueOnce({ ...removed, staked: true }).mockResolvedValue({ ...removed, liquidity: 0n, closed: true });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useGetPositionsByAddress({ address, poolPath: "pool", unstakedOnly: true, fetchAll: true }, { refetchInterval: false }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(removalKey)).toHaveLength(1);
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(queryClient.getQueryData(removalKey)).toEqual([]));
    expect(getPositionById).toHaveBeenCalledWith("42");
    expect(getAllPositionsByAddress).toHaveBeenCalledWith(address, expect.objectContaining({ unstakedOnly: true }));
    expect(getPositionsByAddress).not.toHaveBeenCalled();
  });
});
