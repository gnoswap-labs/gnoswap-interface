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
});
