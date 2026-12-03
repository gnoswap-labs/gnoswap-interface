import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { useRpcQuery } from "./use-rpc-query";

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: jest.fn(),
}));

const mockUseGnoswapContext = useGnoswapContext as jest.Mock;

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
};

describe("useRpcQuery", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("does not execute queryFn when rpcProvider is null even if options.enabled is true", async () => {
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: null });
    const queryFn = jest.fn().mockResolvedValue("rpc-data");

    const { result } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["rpc-test-null-provider"],
          queryFn,
          enabled: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe("idle");
    });

    expect(queryFn).not.toHaveBeenCalled();
  });

  it("does not execute queryFn when options.enabled is false even if rpcProvider is present", async () => {
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider" } });
    const queryFn = jest.fn().mockResolvedValue("rpc-data");

    const { result } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["rpc-test-disabled"],
          queryFn,
          enabled: false,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe("idle");
    });

    expect(queryFn).not.toHaveBeenCalled();
  });

  it("executes queryFn immediately when rpcProvider transitions from null to an object", async () => {
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: null });
    const queryFn = jest.fn().mockResolvedValue("rpc-data");

    const { result, rerender } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["rpc-test-transition"],
          queryFn,
        }),
      { wrapper: createWrapper() },
    );

    expect(queryFn).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");

    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider" } });
    rerender();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe("rpc-data");
  });

  it("isolates cached data on chain switch and fetches new chain data once rpcProvider is ready", async () => {
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider-a" }, currentChainId: "chain-a" });
    const queryFn = jest.fn().mockResolvedValueOnce("chain-a-data").mockResolvedValueOnce("chain-b-data");

    const { result, rerender } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["rpc-test-chain-switch", "pool-path"],
          queryFn,
          staleTime: 60_000,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.data).toBe("chain-a-data");
    });
    expect(queryFn).toHaveBeenCalledTimes(1);

    mockUseGnoswapContext.mockReturnValue({ rpcProvider: null, currentChainId: "chain-b" });
    rerender();

    expect(result.current.data).toBeUndefined();
    expect(result.current.fetchStatus).toBe("idle");
    expect(queryFn).toHaveBeenCalledTimes(1);

    // chain-b rpcProvider becomes ready — must fetch chain-b data despite staleTime.
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider-b" }, currentChainId: "chain-b" });
    rerender();

    await waitFor(() => {
      expect(result.current.data).toBe("chain-b-data");
    });
    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it("blocks imperative refetch when rpcProvider is null and runs refetch once rpcProvider is ready", async () => {
    mockUseGnoswapContext.mockReturnValue({ rpcProvider: null, currentChainId: "chain-a" });
    const queryFn = jest.fn().mockResolvedValueOnce("first").mockResolvedValueOnce("second");

    const { result, rerender } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["rpc-test-refetch"],
          queryFn,
        }),
      { wrapper: createWrapper() },
    );

    const skipped = await result.current.refetch();
    expect(queryFn).not.toHaveBeenCalled();
    expect(skipped.data).toBeUndefined();

    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider-a" }, currentChainId: "chain-a" });
    rerender();

    await waitFor(() => {
      expect(result.current.data).toBe("first");
    });
    expect(queryFn).toHaveBeenCalledTimes(1);

    const refetched = await result.current.refetch();
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(refetched.data).toBe("second");
  });

  it("does not duplicate currentChainId when queryKey already contains it", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    mockUseGnoswapContext.mockReturnValue({ rpcProvider: { id: "provider-a" }, currentChainId: "chain-a" });
    const queryFn = jest.fn().mockResolvedValue("balance-10");

    const { result } = renderHook(
      () =>
        useRpcQuery({
          queryKey: ["account-balance", "chain-a", "g1addr", "ugnot"],
          queryFn,
        }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.data).toBe("balance-10");
    });

    expect(queryClient.getQueryData(["account-balance", "chain-a", "g1addr", "ugnot"])).toBe("balance-10");
    expect(queryClient.getQueryData(["account-balance", "chain-a", "g1addr", "ugnot", "chain-a"])).toBeUndefined();
  });
});
