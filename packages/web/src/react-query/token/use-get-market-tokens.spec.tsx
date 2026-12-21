import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { MarketTokenListRequest } from "@repositories/token";
import { useGetMarketTokens } from "./use-get-market-tokens";
import { useGetTokens } from "./use-get-tokens";

jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: jest.fn() }));

const initial: MarketTokenListRequest = {
  page: 1,
  limit: 20,
  keyword: "",
  showUnverified: false,
  sortBy: "volume24h",
  order: "desc",
};

describe("market token cache", () => {
  it("keeps filtered pages separate from one another and from the full metadata list", async () => {
    const getTokens = jest.fn().mockResolvedValue({ tokens: [{ path: "all-metadata" }] });
    const getMarketTokens = jest.fn().mockImplementation(async (params: MarketTokenListRequest) => ({
      tokens: [{ token: { path: `${params.page}-${params.keyword}-${params.order}` } }],
      totalCount: 40,
    }));
    (useGnoswapContext as jest.Mock).mockReturnValue({ tokenRepository: { getTokens, getMarketTokens } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ params }) => ({ page: useGetMarketTokens(params), full: useGetTokens(false) }),
      { initialProps: { params: initial }, wrapper },
    );
    await waitFor(() => expect(result.current.page.data?.tokens[0].token.path).toBe("1--desc"));
    await waitFor(() => expect(result.current.full.data?.tokens[0].path).toBe("all-metadata"));

    rerender({ params: { ...initial, page: 2 } });
    await waitFor(() => expect(result.current.page.data?.tokens[0].token.path).toBe("2--desc"));
    rerender({ params: { ...initial, page: 1, keyword: "Gno", order: "asc" } });
    await waitFor(() => expect(result.current.page.data?.tokens[0].token.path).toBe("1-Gno-asc"));
    rerender({ params: initial });
    expect(result.current.page.data?.tokens[0].token.path).toBe("1--desc");
    expect(result.current.full.data?.tokens[0].path).toBe("all-metadata");
    await waitFor(() => expect(getMarketTokens).toHaveBeenCalledTimes(4));
    client.clear();
  });

  it("does not show the previous page while a new page is pending or after a late response", async () => {
    let resolveSecond: (value: unknown) => void = () => undefined;
    const secondPage = new Promise(resolve => {
      resolveSecond = resolve;
    });
    const getMarketTokens = jest
      .fn()
      .mockImplementation((params: MarketTokenListRequest) =>
        params.page === 1 ? Promise.resolve({ tokens: [{ token: { path: "first" } }], totalCount: 40 }) : secondPage,
      );
    (useGnoswapContext as jest.Mock).mockReturnValue({ tokenRepository: { getMarketTokens } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, keepPreviousData: true } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(({ params }) => useGetMarketTokens(params), {
      initialProps: { params: initial },
      wrapper,
    });
    await waitFor(() => expect(result.current.data?.tokens[0].token.path).toBe("first"));
    rerender({ params: { ...initial, page: 2 } });
    expect(result.current.data).toBeUndefined();
    rerender({ params: initial });
    await act(async () => resolveSecond({ tokens: [{ token: { path: "second" } }], totalCount: 40 }));
    expect(result.current.data?.tokens[0].token.path).toBe("first");
    client.clear();
  });
});
