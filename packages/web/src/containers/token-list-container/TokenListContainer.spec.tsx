import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenState } from "@states/index";
import { MarketTokenListRequest } from "@repositories/token";
import TokenListContainer from "./TokenListContainer";

jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: jest.fn() }));

jest.mock("next-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@query/token", () => ({ useGetMarketTokens: jest.fn() }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({
    getGnotPath: (token: TokenModel | undefined) =>
      token?.path === "gno.land/r/demo/wugnot"
        ? { ...token, name: "Gno", symbol: "GNOT", displaySymbol: "GNOT" }
        : token ?? { path: "", name: "", symbol: "", displaySymbol: "", logoURI: "" },
  }),
}));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: jest.fn() }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithTokenPath: jest.fn(), movePageWithPoolPath: mockMovePool }),
}));
jest.mock("@hooks/common/use-prefetch-navigation", () => ({
  usePrefetchNavigation: () => ({ prefetch: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-price-info", () => ({
  useTokenPriceInfo: () => ({ priceStyle: { className: "" }, shouldShowPriceWarning: false }),
}));
jest.mock("@components/common/token-info-cell/TokenInfoCell", () => ({
  __esModule: true,
  default: ({ token }: { token: TokenModel }) => <span>{token.name}</span>,
}));
jest.mock("@components/common/double-logo/DoubleLogo", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/simple-line-graph/SimpleLineGraph", () => ({
  __esModule: true,
  default: ({ datas }: { datas: number[] }) => <span data-testid="graph">{datas.join(",")}</span>,
}));

const mockMovePool = jest.fn();
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useGetMarketTokens } = require("@query/token");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useWindowSize } = require("@hooks/common/use-window-size");

const token = (path: string, name: string, symbol: string): TokenModel => ({
  path,
  name,
  symbol,
  displaySymbol: symbol,
  type: path === "ugnot" ? "Native" : "GRC20",
  chainId: "dev",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: path,
});
const native = token("ugnot", "Gno", "GNOT");
const wrapped = token("gno.land/r/demo/wugnot", "Wrapped Gno", "WGNOT");
const quote = token("gno.land/r/demo/usdc", "USD Coin", "USDC");
const price = {
  usd: "2",
  marketCap: "10000",
  lockedTokensUsd: "42",
  volumeUsd24h: "123",
  mostLiquidityPool: `${wrapped.path}:${quote.path}:3000`,
  priceGradeType: "ORACLE",
  last7d: [
    { time: "2025-01-02", price: "1.5" },
    { time: "2025-01-01", price: "1" },
  ],
  pricesBefore: { latestPrice: "2", price1d: "1", price7d: "4", price30d: "1" },
};

const renderContainer = (store = createStore()) =>
  render(
    <JotaiProvider store={store}>
      <GnoswapThemeProvider>
        <TokenListContainer />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("Home token market pagination", () => {
  beforeEach(() => {
    localStorage.clear();
    useWindowSize.mockReturnValue({ breakpoint: "web", handleBreakpoint: jest.fn() });
    useGetMarketTokens.mockImplementation((params: MarketTokenListRequest) => ({
      data: { tokens: [{ token: native, price, poolTokens: [wrapped, quote] }], totalCount: params.keyword ? 1 : 45 },
      error: null,
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    }));
  });

  it.each([false, true])("keeps the final verification choice (%s) through late responses and polling", async final => {
    jest.useFakeTimers();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(TokenState.showUnverifiedTokens, final);
    const response = (enabled: boolean) => ({
      tokens: (enabled ? [native, quote] : [native]).map(token => ({ token, price, poolTokens: [] })),
      totalCount: enabled ? 21 : 1,
    });
    const pending = new Map<boolean, () => void>();
    const getMarketTokens = jest.fn(({ showUnverified }: MarketTokenListRequest) =>
      new Promise(resolve => pending.set(showUnverified, () => resolve(response(showUnverified)))),
    );
    (useGnoswapContext as jest.Mock).mockReturnValue({ tokenRepository: { getMarketTokens } });
    useGetMarketTokens.mockImplementation(jest.requireActual("@query/token/use-get-market-tokens").useGetMarketTokens);
    const view = render(
      <QueryClientProvider client={client}>
        <JotaiProvider store={store}>
          <GnoswapThemeProvider>
            <TokenListContainer />
          </GnoswapThemeProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );
    const settle = async (enabled: boolean) => {
      await act(async () => pending.get(enabled)!());
      await act(async () => jest.advanceTimersByTime(1));
    };
    const toggle = screen.getByRole("checkbox");
    const assertFinal = () => {
      expect(toggle).toHaveProperty("checked", final);
      expect(screen.getByText("Gno")).toBeInTheDocument();
      expect(!!screen.queryByText("USD Coin")).toBe(final);
      expect(!!screen.queryByRole("button", { name: "2" })).toBe(final);
    };
    await settle(final);
    fireEvent.click(toggle);
    expect(screen.queryByText("Gno")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    assertFinal(); // Cached rows and pagination remain visible before revalidation.
    await settle(final);
    await settle(!final);
    assertFinal();
    getMarketTokens.mockClear();
    await act(async () => jest.advanceTimersByTime(5000));
    expect(getMarketTokens).toHaveBeenCalledWith(expect.objectContaining({ showUnverified: final }));
    await settle(final);
    assertFinal();
    view.unmount();
    client.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("starts on page 1 and displays server-provided market and pool data with continuous desktop ranks", () => {
    const { container } = renderContainer();
    expect(useGetMarketTokens).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      keyword: "",
      showUnverified: false,
      type: undefined,
      sortBy: "volume24h",
      order: "desc",
    });
    expect(container.querySelector(".token-index")).toHaveTextContent("1");
    expect(screen.getByText("$10,000")).toBeInTheDocument();
    expect(screen.getByTestId("graph")).toHaveTextContent("1,1.5,2");
    fireEvent.click(screen.getByText("0.3%"));
    expect(mockMovePool).toHaveBeenCalledWith("POOL", `${wrapped.path}:${quote.path}:3000`);

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.getByText("21")).toBeInTheDocument();
  });

  it("shows continuous ranks on mobile as well", () => {
    useWindowSize.mockReturnValue({ breakpoint: "mobile", handleBreakpoint: jest.fn() });
    const { container } = renderContainer();
    expect(container.querySelector(".token-index")).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("21")).toBeInTheDocument();
  });

  it("resets page on search, token type, sort, and verification changes", () => {
    jest.useFakeTimers();
    renderContainer();
    const pageTwo = () => fireEvent.click(screen.getByRole("button", { name: "2" }));
    pageTwo();
    fireEvent.change(screen.getByPlaceholderText("Main:search"), { target: { value: "Gno" } });
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, keyword: "" }));
    act(() => jest.advanceTimersByTime(300));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, keyword: "Gno" }));
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Main:search"), { target: { value: "" } });
    act(() => jest.advanceTimersByTime(300));
    pageTwo();
    fireEvent.click(screen.getByRole("button", { name: "GRC20" }));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, type: "grc20" }));
    pageTwo();
    fireEvent.click(screen.getByText("Main:tokenList.header.priceCol"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, sortBy: "price", order: "desc" }),
    );
    pageTwo();
    fireEvent.click(screen.getByLabelText("common:tokenList.showUnverifiedTokens"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, showUnverified: true }));
  });

  it.each([
    ["Main:tokenList.header.nameCol", "name", "asc"],
    ["Main:tokenList.header.priceCol", "price", "desc"],
    ["1d", "change1d", "desc"],
    ["7d", "change7d", "desc"],
    ["30d", "change30d", "desc"],
    ["Main:tokenList.header.marketCapCol", "marketCap", "desc"],
    ["TVL", "liquidity", "desc"],
  ])("keeps %s sorting active when searching", (heading, sortBy, order) => {
    jest.useFakeTimers();
    renderContainer();
    fireEvent.click(screen.getByText(heading));
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.change(screen.getByPlaceholderText("Main:search"), { target: { value: "Gno" } });
    act(() => jest.advanceTimersByTime(300));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, keyword: "Gno", sortBy, order }),
    );
  });

  it("reverses a selected sort and returns to the first page", () => {
    renderContainer();
    fireEvent.click(screen.getByText("Main:tokenList.header.priceCol"));
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByText("Main:tokenList.header.priceCol"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, sortBy: "price", order: "asc" }),
    );
  });

  it("returns to the last available page when a refreshed result shrinks", () => {
    let totalCount = 45;
    useGetMarketTokens.mockImplementation(() => ({
      data: { tokens: [{ token: native, price, poolTokens: [wrapped, quote] }], totalCount },
      error: null,
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    }));
    const store = createStore();
    const view = renderContainer(store);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    totalCount = 10;
    view.rerender(
      <JotaiProvider store={store}>
        <GnoswapThemeProvider>
          <TokenListContainer />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(view.container.querySelector(".token-index")).toHaveTextContent("1");
  });

  it("resets the page when another control changes the shared verification filter", () => {
    const store = createStore();
    renderContainer(store);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    act(() => store.set(TokenState.showUnverifiedTokens, true));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, showUnverified: true }));
  });

  it("keeps loading until this page's market response arrives", () => {
    useGetMarketTokens.mockReturnValue({
      data: undefined,
      error: null,
      isFetched: false,
      isFetchedAfterMount: false,
      refetch: jest.fn(),
    });
    const view = renderContainer();
    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
    view.unmount();
    useGetMarketTokens.mockReturnValue({
      data: { tokens: [], totalCount: 0 },
      error: null,
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    });
    renderContainer();
    expect(screen.getByText("Main:tokenList.emptyText")).toBeInTheDocument();
  });

  it("debounces rapid typing before changing the query or page", () => {
    jest.useFakeTimers();
    renderContainer();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    const search = screen.getByPlaceholderText("Main:search");
    fireEvent.change(search, { target: { value: "G" } });
    act(() => jest.advanceTimersByTime(150));
    fireEvent.change(search, { target: { value: "Gn" } });
    act(() => jest.advanceTimersByTime(150));
    fireEvent.change(search, { target: { value: "Gno" } });
    act(() => jest.advanceTimersByTime(299));
    expect(search).toHaveValue("Gno");
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, keyword: "" }));
    act(() => jest.advanceTimersByTime(1));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, keyword: "Gno" }));
  });

  it("keeps row numbers non-sortable instead of reversing volume", () => {
    const { container } = renderContainer();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByText("#"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, sortBy: "volume24h", order: "desc" }),
    );
    expect(container.querySelector(".token-index")).toHaveTextContent("21");
    expect(screen.getByText("#").parentElement).not.toHaveClass("sort");
  });

  it("shows the server's name order A–Z on the first click and Z–A on the second", () => {
    useGetMarketTokens.mockImplementation((params: MarketTokenListRequest) => ({
      data: {
        tokens: (params.order === "asc" ? [native, quote] : [quote, native]).map(item => ({
          token: item,
          price,
          poolTokens: [wrapped, quote],
        })),
        totalCount: 2,
      },
      error: null,
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    }));
    const { container } = renderContainer();
    const names = () => Array.from(container.querySelectorAll(".name-col")).map(row => row.textContent);
    expect(names()).toEqual(["USD Coin", "Gno"]);
    fireEvent.click(screen.getByText("Main:tokenList.header.nameCol"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: "name", order: "asc" }));
    expect(names()).toEqual(["Gno", "USD Coin"]);
    fireEvent.click(screen.getByText("Main:tokenList.header.nameCol"));
    expect(useGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: "name", order: "desc" }));
    expect(names()).toEqual(["USD Coin", "Gno"]);
  });

  it.each([
    ["unknown fee", `${wrapped.path}:${quote.path}:2500`, [wrapped, quote]],
    ["missing token", `${wrapped.path}:${quote.path}:3000`, [wrapped]],
    ["missing component", `${wrapped.path}::3000`, [wrapped, quote]],
    ["extra component", `${wrapped.path}:${quote.path}:3000:extra`, [wrapped, quote]],
    ["duplicate token", `${wrapped.path}:${wrapped.path}:3000`, [wrapped]],
  ])("does not show a pool for %s", (_label, poolPath, poolTokens) => {
    useGetMarketTokens.mockReturnValue({
      data: {
        tokens: [{ token: native, price: { ...price, mostLiquidityPool: poolPath }, poolTokens }],
        totalCount: 1,
      },
      error: null,
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    });
    renderContainer();
    expect(screen.getByText("Gno")).toBeInTheDocument();
    expect(screen.queryByText("0.3%")).not.toBeInTheDocument();
    expect(mockMovePool).not.toHaveBeenCalled();
  });

  it.each(["web", "mobile"])("keeps loaded tokens visible after a failed refresh on %s", breakpoint => {
    useWindowSize.mockReturnValue({ breakpoint, handleBreakpoint: jest.fn() });
    useGetMarketTokens.mockReturnValue({
      data: { tokens: [{ token: native, price, poolTokens: [wrapped, quote] }], totalCount: 1 },
      error: new Error("refresh failed"),
      isFetched: true,
      isFetchedAfterMount: true,
      refetch: jest.fn(),
    });
    renderContainer();
    expect(screen.getByText("Gno")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["web", "mobile"])("shows a retryable error instead of an empty result on %s", breakpoint => {
    const refetch = jest.fn();
    useWindowSize.mockReturnValue({ breakpoint, handleBreakpoint: jest.fn() });
    useGetMarketTokens.mockReturnValue({
      data: undefined,
      error: new Error("network error"),
      isFetched: true,
      isFetchedAfterMount: true,
      refetch,
    });
    renderContainer();
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the known page count and hides previous rows while loading another page", () => {
    useGetMarketTokens.mockImplementation((params: MarketTokenListRequest) =>
      params.page === 1
        ? {
            data: { tokens: [{ token: native, price, poolTokens: [wrapped, quote] }], totalCount: 45 },
            error: null,
            isFetched: true,
            isFetchedAfterMount: true,
            refetch: jest.fn(),
          }
        : { data: undefined, error: null, isFetched: false, isFetchedAfterMount: false, refetch: jest.fn() },
    );
    renderContainer();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "3" })).toBeInTheDocument();
    expect(screen.queryByText("Gno")).not.toBeInTheDocument();
    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
  });

  it("does not retain another filter's page count while loading", () => {
    useGetMarketTokens.mockImplementation((params: MarketTokenListRequest) =>
      params.type === "grc20"
        ? { data: undefined, error: null, isFetched: false, isFetchedAfterMount: false, refetch: jest.fn() }
        : {
            data: { tokens: [{ token: native, price, poolTokens: [wrapped, quote] }], totalCount: 45 },
            error: null,
            isFetched: true,
            isFetchedAfterMount: true,
            refetch: jest.fn(),
          },
    );
    renderContainer();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByRole("button", { name: "GRC20" }));
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
    expect(screen.queryByText("Gno")).not.toBeInTheDocument();
  });
});
