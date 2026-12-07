import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { PositionModel } from "@models/position/position-model";
import { GetPositionsByAddressResult } from "@repositories/position/response";
import { QUERY_KEY } from "@query/query-keys";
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

  it("keeps all three staked filters distinct through invalidation", async () => {
    getPositionsByAddress.mockImplementation(async (_address, options) => ({
      positions: [],
      totalCount: options.staked === undefined ? 3 : options.staked ? 2 : 1,
    }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      (staked: boolean | undefined) =>
        useGetPositionsByAddress({ address, staked }, { refetchInterval: false, staleTime: Infinity }),
      { wrapper, initialProps: undefined },
    );
    await waitFor(() => expect(result.current.data?.totalCount).toBe(3));
    rerender(false);
    await waitFor(() => expect(result.current.data?.totalCount).toBe(1));
    rerender(true);
    await waitFor(() => expect(result.current.data?.totalCount).toBe(2));
    expect(getPositionsByAddress).toHaveBeenCalledTimes(3);

    await act(async () => { await queryClient.invalidateQueries([QUERY_KEY.positions, wallet.currentChainId, address]); });
    expect(getPositionsByAddress).toHaveBeenCalledTimes(4);
    rerender(false);
    await waitFor(() => expect(getPositionsByAddress).toHaveBeenCalledTimes(5));
    expect(result.current.data?.totalCount).toBe(1);
    rerender(undefined);
    await waitFor(() => expect(getPositionsByAddress).toHaveBeenCalledTimes(6));
    expect(result.current.data?.totalCount).toBe(3);
    expect(getPositionsByAddress.mock.calls.map(([, options]) => options.staked)).toEqual([
      undefined, false, true, true, false, undefined,
    ]);
  });

  it.each([
    [false, false], [false, true], [true, false], [true, true],
  ])("uses detail for a missing staked=%s position (fetchAll=%s)", async (staked, fetchAll) => {
    const removed = { lpTokenId: "42", poolPath: "pool", liquidity: 10n, closed: false, staked };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [{ txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 }]);
    if (fetchAll) getAllPositionsByAddress.mockResolvedValue({ positions: [], totalCount: 0 });
    else getPositionsByAddress.mockResolvedValue({ positions: [], totalCount: 0 });
    getPositionById.mockResolvedValueOnce({ ...removed, staked: !staked }).mockResolvedValue({ ...removed, liquidity: 0n, closed: true });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useGetPositionsByAddress({ address, poolPath: "pool", staked, fetchAll }, { refetchInterval: false }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(removalKey)).toHaveLength(1);
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(queryClient.getQueryData(removalKey)).toEqual([]));
    expect(getPositionById).toHaveBeenCalledWith("42", 2_000);
    if (fetchAll) {
      expect(getAllPositionsByAddress).toHaveBeenCalledWith(address, expect.objectContaining({ staked }));
      expect(getPositionsByAddress).not.toHaveBeenCalled();
    } else {
      expect(getPositionsByAddress).toHaveBeenCalledWith(address, expect.objectContaining({ staked }));
      expect(getAllPositionsByAddress).not.toHaveBeenCalled();
    }
  });

  it.each([false, true])("reconciles a missing staked=%s position from a partial page", async staked => {
    const removed = { lpTokenId: "42", poolPath: "pool", liquidity: 10n, closed: false, staked };
    const retained = { ...removed, lpTokenId: "41" };
    const other = { ...removed, lpTokenId: "43" };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [{ txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 }]);
    getPositionsByAddress.mockResolvedValue({ positions: [retained], totalCount: 2 });
    getAllPositionsByAddress.mockResolvedValue({ positions: [retained, other], totalCount: 2 });
    getPositionById.mockResolvedValue({ ...removed, liquidity: 0n, closed: true });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useGetPositionsByAddress(
        { address, poolPath: "pool", staked, page: 1, limit: 1 },
        { refetchInterval: false },
      ),
      { wrapper },
    );
    await waitFor(() => expect(queryClient.getQueryData(removalKey)).toEqual([]));
    expect(result.current.data).toMatchObject({ positions: [retained], totalCount: 2 });
    expect(getPositionsByAddress).toHaveBeenCalledWith(address, expect.objectContaining({ staked, page: 1, limit: 1 }));
    expect(getAllPositionsByAddress).toHaveBeenCalledWith(address, expect.objectContaining({ staked }));
    expect(getPositionById).toHaveBeenCalledWith("42", 2_000);
  });

  it.each([
    [false, "resolve"], [false, "reject"], [true, "resolve"], [true, "reject"],
  ] as const)("bounds a hanging detail lookup without bounding the list (fetchAll=%s, late %s)", async (fetchAll, late) => {
    jest.useFakeTimers();
    const setTimer = jest.spyOn(global, "setTimeout");
    const clearTimer = jest.spyOn(global, "clearTimeout");
    const primary = Promise.withResolvers<GetPositionsByAddressResult>();
    const detail = Promise.withResolvers<PositionModel>();
    const eligible = { lpTokenId: "7", poolPath: "pool", liquidity: 5n, closed: false, staked: false } as PositionModel;
    const removals = ["42", "43"].map(lpTokenId => ({
      txHash: `tx${lpTokenId}`, lpTokenId, poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1,
    }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, removals);
    (fetchAll ? getAllPositionsByAddress : getPositionsByAddress).mockReturnValue(primary.promise);
    getPositionById.mockImplementation(id => id === "42"
      ? detail.promise
      : Promise.resolve({ ...eligible, lpTokenId: "43", liquidity: 0n, closed: true }));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => useGetPositionsByAddress({ address, poolPath: "pool", staked: false, fetchAll }, { refetchInterval: false }),
      { wrapper },
    );
    try {
      await act(async () => { jest.advanceTimersByTime(2_500); });
      expect(result.current.isInitialLoading).toBe(true);
      expect(getPositionById).not.toHaveBeenCalled();

      await act(async () => { primary.resolve({ positions: [eligible], totalCount: 1 }); });
      expect(getPositionById).toHaveBeenCalledWith("42", 2_000);
      expect(getPositionById).toHaveBeenCalledWith("43", 2_000);
      const timerIndex = setTimer.mock.calls.findIndex(([, delay]) => delay === 2_000);
      expect(timerIndex).toBeGreaterThanOrEqual(0);
      const evidenceTimer = setTimer.mock.results[timerIndex].value;
      await act(async () => { jest.advanceTimersByTime(1_999); });
      expect(result.current.isInitialLoading).toBe(true);
      await act(async () => { jest.advanceTimersByTime(1); });
      await waitFor(() => expect(result.current.data?.positions).toEqual([eligible]));
      await waitFor(() => expect(queryClient.getQueryData(removalKey)).toEqual([removals[0]]));
      expect(clearTimer).toHaveBeenCalledWith(evidenceTimer);

      await act(async () => {
        if (late === "resolve") detail.resolve({ ...eligible, lpTokenId: "42", liquidity: 0n, closed: true });
        else detail.reject(new Error("late failure"));
      });
      expect(result.current.data?.positions).toEqual([eligible]);
      expect(queryClient.getQueryData(removalKey)).toEqual([removals[0]]);
    } finally {
      unmount();
      setTimer.mockRestore();
      clearTimer.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each(["success", "rejection"] as const)("cleans up a completed detail lookup on %s", async outcome => {
    jest.useFakeTimers();
    const setTimer = jest.spyOn(global, "setTimeout");
    const clearTimer = jest.spyOn(global, "clearTimeout");
    const removal = { txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [removal]);
    getPositionsByAddress.mockResolvedValue({ positions: [], totalCount: 0 });
    if (outcome === "success") {
      getPositionById.mockResolvedValue({ lpTokenId: "42", poolPath: "pool", liquidity: 0n, closed: true });
    } else {
      getPositionById.mockRejectedValue(new Error("detail unavailable"));
    }
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => useGetPositionsByAddress({ address, staked: false }, { refetchInterval: false }),
      { wrapper },
    );
    try {
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      await waitFor(() => expect(queryClient.getQueryData(removalKey)).toEqual(outcome === "success" ? [] : [removal]));
      const timerIndex = setTimer.mock.calls.findIndex(([, delay]) => delay === 2_000);
      expect(timerIndex).toBeGreaterThanOrEqual(0);
      expect(clearTimer).toHaveBeenCalledWith(setTimer.mock.results[timerIndex].value);
    } finally {
      unmount();
      setTimer.mockRestore();
      clearTimer.mockRestore();
      jest.useRealTimers();
    }
  });

  it("cleans up a cancelled lookup and ignores its late result", async () => {
    jest.useFakeTimers();
    const setTimer = jest.spyOn(global, "setTimeout");
    const clearTimer = jest.spyOn(global, "clearTimeout");
    const detail = Promise.withResolvers<PositionModel>();
    const removal = { txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [removal]);
    getPositionsByAddress.mockResolvedValue({ positions: [], totalCount: 0 });
    getPositionById.mockReturnValue(detail.promise);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => useGetPositionsByAddress({ address, staked: false }, { refetchInterval: false }),
      { wrapper },
    );
    try {
      await act(async () => { await Promise.resolve(); });
      expect(getPositionById).toHaveBeenCalledWith("42", 2_000);
      const timerIndex = setTimer.mock.calls.findIndex(([, delay]) => delay === 2_000);
      expect(timerIndex).toBeGreaterThanOrEqual(0);
      const evidenceTimer = setTimer.mock.results[timerIndex].value;
      await act(async () => { await queryClient.cancelQueries([QUERY_KEY.positions, wallet.currentChainId, address]); });
      expect(clearTimer).toHaveBeenCalledWith(evidenceTimer);
      await act(async () => {
        detail.resolve({ lpTokenId: "42", poolPath: "pool", liquidity: 0n, closed: true } as PositionModel);
        jest.advanceTimersByTime(2_500);
      });
      expect(result.current.data).toBeUndefined();
      expect(queryClient.getQueryData(removalKey)).toEqual([removal]);
    } finally {
      unmount();
      setTimer.mockRestore();
      clearTimer.mockRestore();
      jest.useRealTimers();
    }
  });

  it("keeps stale cached positions suppressed when a newer refetch cancels an older detail lookup", async () => {
    jest.useFakeTimers();
    const oldDetail = Promise.withResolvers<PositionModel>();
    const eligible = { lpTokenId: "7", poolPath: "pool", liquidity: 5n, closed: false, staked: false } as PositionModel;
    const stale = { ...eligible, lpTokenId: "42", liquidity: 10n, staked: true };
    const removal = { txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [removal]);
    getPositionsByAddress.mockResolvedValue({ positions: [eligible], totalCount: 1 });
    getPositionById.mockResolvedValueOnce(stale)
      .mockReturnValueOnce(oldDetail.promise)
      .mockRejectedValueOnce(new Error("detail unavailable"));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => ({
        active: useGetPositionsByAddress({ address, poolPath: "pool", staked: false }, { refetchInterval: false }),
        stale: useGetPositionsByAddress(
          { address, poolPath: "pool", staked: true },
          { enabled: false, initialData: { positions: [stale], totalCount: 1 }, refetchInterval: false },
        ),
      }),
      { wrapper },
    );
    try {
      await waitFor(() => expect(result.current.active.data?.positions).toEqual([eligible]));
      expect(result.current.stale.data?.positions).toEqual([]);
      expect(queryClient.getQueryData(removalKey)).toEqual([removal]);

      await act(async () => { void result.current.active.refetch(); });
      expect(getPositionById).toHaveBeenCalledTimes(2);
      await act(async () => { await result.current.active.refetch(); });
      expect(getPositionById).toHaveBeenCalledTimes(3);
      expect(queryClient.getQueryData(removalKey)).toEqual([removal]);

      await act(async () => { oldDetail.resolve({ ...stale, liquidity: 0n, closed: true }); });
      expect(result.current.active.data?.positions).toEqual([eligible]);
      expect(result.current.stale.data?.positions).toEqual([]);
      expect(queryClient.getQueryData(removalKey)).toEqual([removal]);
    } finally {
      unmount();
      jest.useRealTimers();
    }
  });

  it.each([
    { stakedOnly: true },
    { withAvailableStake: true },
  ])("bounds missing detail on a partial page with %p", async filter => {
    jest.useFakeTimers();
    const retained = { lpTokenId: "7", poolPath: "pool", liquidity: 5n, closed: false } as PositionModel;
    const other = { ...retained, lpTokenId: "8" };
    const removal = { txHash: "tx", lpTokenId: "42", poolPath: "pool", liquidity: "10", indexedAt: Date.now() - 1 };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    const removalKey = confirmedPositionRemovalsKey(wallet.currentChainId, address);
    queryClient.setQueryData(removalKey, [removal]);
    getPositionsByAddress.mockResolvedValue({ positions: [retained], totalCount: 2 });
    getAllPositionsByAddress.mockResolvedValue({ positions: [retained, other], totalCount: 2 });
    getPositionById.mockReturnValue(Promise.withResolvers<PositionModel>().promise);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => useGetPositionsByAddress({ address, page: 1, limit: 1, ...filter }, { refetchInterval: false }),
      { wrapper },
    );
    try {
      await act(async () => { await Promise.resolve(); });
      expect(getAllPositionsByAddress).toHaveBeenCalledTimes(1);
      expect(getPositionById).toHaveBeenCalledWith("42", 2_000);
      await act(async () => { jest.advanceTimersByTime(2_000); });
      await waitFor(() => expect(result.current.data).toMatchObject({ positions: [retained], totalCount: 2 }));
      expect(queryClient.getQueryData(removalKey)).toEqual([removal]);
    } finally {
      unmount();
      jest.useRealTimers();
    }
  });
});
