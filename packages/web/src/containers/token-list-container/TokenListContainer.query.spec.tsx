import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";

import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { MarketTokenListRequest } from "@repositories/token";
import TokenListContainer from "./TokenListContainer";

jest.mock("next-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@query/token", () => ({
  useGetMarketTokens: jest.requireActual("@query/token/use-get-market-tokens").useGetMarketTokens,
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ tokenRepository: { getMarketTokens: mockGetMarketTokens } }),
}));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: "web", handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithTokenPath: jest.fn(), movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/common/use-prefetch-navigation", () => ({ usePrefetchNavigation: () => ({ prefetch: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-price-info", () => ({
  useTokenPriceInfo: () => ({ priceStyle: { className: "" }, shouldShowPriceWarning: false }),
}));
jest.mock("@components/common/token-info-cell/TokenInfoCell", () => ({
  __esModule: true,
  default: ({ token }: { token: TokenModel }) => <span>{token.name}</span>,
}));
jest.mock("@components/common/double-logo/DoubleLogo", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/simple-line-graph/SimpleLineGraph", () => ({ __esModule: true, default: () => null }));

const mockGetMarketTokens = jest.fn();
const first: TokenModel = {
  path: "ugnot",
  name: "First token",
  symbol: "ONE",
  displaySymbol: "ONE",
  type: "Native",
  chainId: "dev",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: "ugnot",
};
const second: TokenModel = {
  ...first,
  path: "gno.land/r/demo/two",
  name: "Second token",
  symbol: "TWO",
  displaySymbol: "TWO",
  type: "GRC20",
};
const price = { priceGradeType: "ORACLE", last7d: [], pricesBefore: {} };

const renderMarket = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <JotaiProvider>
        <GnoswapThemeProvider>
          <TokenListContainer />
        </GnoswapThemeProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
};

afterEach(() => mockGetMarketTokens.mockReset());

describe("token market queries", () => {
  it("revalidates a cached empty page before clamping after a 21 → 20 → 21 count change", async () => {
    let totalCount = 21;
    let holdPageTwo = false;
    let resolvePageTwo: (value: unknown) => void = () => undefined;
    const pendingPageTwo = new Promise(resolve => {
      resolvePageTwo = resolve;
    });
    mockGetMarketTokens.mockImplementation((params: MarketTokenListRequest) => {
      if (params.page === 2 && holdPageTwo) return pendingPageTwo;
      const token = params.page === 1 ? first : second;
      return Promise.resolve({
        tokens: params.page === 2 && totalCount <= 20 ? [] : [{ token, price, poolTokens: [] }],
        totalCount,
      });
    });
    const { client, unmount } = renderMarket();
    await screen.findByText("First token");
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText("Second token");

    totalCount = 20;
    await act(async () => {
      await client.invalidateQueries();
    });
    await screen.findByText("First token");
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();

    totalCount = 21;
    await act(async () => {
      await client.invalidateQueries();
    });
    await screen.findByRole("button", { name: "2" });
    holdPageTwo = true;
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByRole("button", { name: "2" })).toHaveClass("selected");
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
    expect(screen.queryByText("First token")).not.toBeInTheDocument();

    await act(async () => {
      resolvePageTwo({ tokens: [{ token: second, price, poolTokens: [] }], totalCount: 21 });
    });
    expect(await screen.findByText("Second token")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2" })).toHaveClass("selected");
    unmount();
    client.clear();
  });

  it("keeps navigation on a failed second page reached during cached filter revalidation", async () => {
    let refreshing = false;
    let failSecond!: (error: Error) => void;
    mockGetMarketTokens.mockImplementation(({ page, showUnverified }: MarketTokenListRequest) => {
      if (page === 2) return new Promise((_, reject) => { failSecond = reject; });
      if (refreshing) return new Promise(() => {});
      return Promise.resolve({
        tokens: [{ token: showUnverified ? second : first, price, poolTokens: [] }],
        totalCount: showUnverified ? 1 : 21,
      });
    });
    const { client, unmount } = renderMarket();
    await screen.findByText("First token");
    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByText("Second token");
    refreshing = true;
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByRole("button", { name: "2" })).toHaveClass("selected");
    await act(async () => failSecond(new Error("unavailable")));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    expect(await screen.findByText("First token")).toBeInTheDocument();
    unmount();
    client.clear();
  });

  it("retries the active failed page and restores its rows", async () => {
    let failPageTwo = true;
    mockGetMarketTokens.mockImplementation((params: MarketTokenListRequest) => {
      if (params.page === 2 && failPageTwo) return Promise.reject(new Error("unavailable"));
      const token = params.page === 1 ? first : second;
      return Promise.resolve({ tokens: [{ token, price, poolTokens: [] }], totalCount: 21 });
    });
    const { client, unmount } = renderMarket();
    await screen.findByText("First token");
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
    failPageTwo = false;
    fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
    expect(await screen.findByText("Second token")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    unmount();
    client.clear();
  });

  it("sends one request for rapid search input", async () => {
    mockGetMarketTokens.mockResolvedValue({ tokens: [{ token: first, price, poolTokens: [] }], totalCount: 1 });
    const { client, unmount } = renderMarket();
    await screen.findByText("First token");
    const search = screen.getByPlaceholderText("Main:search");
    fireEvent.change(search, { target: { value: "G" } });
    fireEvent.change(search, { target: { value: "Gn" } });
    fireEvent.change(search, { target: { value: "Gno" } });
    expect(mockGetMarketTokens).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockGetMarketTokens).toHaveBeenCalledTimes(2));
    expect(mockGetMarketTokens).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, keyword: "Gno" }));
    unmount();
    client.clear();
  });
});
