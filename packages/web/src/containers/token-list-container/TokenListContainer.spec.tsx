import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";
import { TABLE_HEAD } from "@components/home/token-list/token-list.types";

import TokenListContainer from "./TokenListContainer";

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@constants/table.constant", () => ({ MAIN_TOKEN_LIST_SIZE: 3 }));

jest.mock("@query/token", () => ({
  useGetAllTokenPrices: jest.fn(),
  useGetTradableTokens: jest.fn(),
}));

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({
    wugnotPath: "gno.land/r/demo/wugnot",
    getGnotPath: (token?: Partial<TokenModel>) => ({
      path: token?.path ?? "",
      name: token?.name ?? "",
      symbol: token?.symbol ?? "",
      displaySymbol: token?.displaySymbol ?? "",
      logoURI: token?.logoURI ?? "",
    }),
  }),
}));

jest.mock("@hooks/common/use-loading", () => ({
  useLoading: () => ({ isLoadingTokens: false }),
}));

jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({
    breakpoint: "web",
    handleBreakpoint: jest.fn(),
    width: 1440,
    isMobile: false,
    isWeb: true,
    isTablet: false,
  }),
}));

jest.mock("@components/home/token-info/TokenInfo", () => ({
  __esModule: true,
  default: ({ item }: { item: { token: { name: string; symbol: string } } }) => (
    <div data-testid="token-row">
      {item.token.name} ({item.token.symbol})
    </div>
  ),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useGetAllTokenPrices, useGetTradableTokens } = require("@query/token");

const makeToken = (overrides: Partial<TokenModel>): TokenModel => ({
  path: "gno.land/r/demo/token",
  type: "GRC20",
  chainId: "dev",
  name: "Token",
  symbol: "TKN",
  displaySymbol: "TKN",
  decimals: 6,
  logoURI: "",
  createdAt: "2024-01-01T00:00:00Z",
  priceID: "gno.land/r/demo/token",
  ...overrides,
});

const verifiedToken = makeToken({
  path: "gno.land/r/demo/verified",
  name: "VerifiedToken",
  symbol: "VER",
  priceID: "gno.land/r/demo/verified",
  isVerified: true,
});

const unverifiedToken = makeToken({
  path: "gno.land/r/demo/unverified",
  name: "UnverifiedToken",
  symbol: "UNV",
  priceID: "gno.land/r/demo/unverified",
  isVerified: false,
});

const missingPriceToken = makeToken({
  path: "gno.land/r/demo/noprice",
  name: "NoPriceToken",
  symbol: "NPR",
  priceID: "gno.land/r/demo/noprice",
  isVerified: true,
});

const renderContainer = (store = createStore()) =>
  render(
    <JotaiProvider store={store}>
      <GnoswapThemeProvider>
        <TokenListContainer />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("TokenListContainer token filtering", () => {
  beforeEach(() => {
    localStorage.clear();
    useGetAllTokenPrices.mockReturnValue({ data: {} });
    useGetTradableTokens.mockImplementation((showUnverified: boolean) => ({
      data: {
        tokens: showUnverified ? [verifiedToken, unverifiedToken] : [verifiedToken],
      },
      error: null,
      isFetched: true,
    }));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const getToggle = () => screen.getByLabelText("common:tokenList.showUnverifiedTokens");
  const getRenderedTokenRows = () => screen.queryAllByTestId("token-row").map(row => row.textContent ?? "");

  it("renders the toggle in OFF state by default", () => {
    renderContainer();

    const toggle = getToggle();
    expect(toggle).not.toBeChecked();
    expect(useGetTradableTokens).toHaveBeenLastCalledWith(false);
  });

  it("hides unverified tokens by default and shows verified tokens", () => {
    renderContainer();

    const rows = getRenderedTokenRows();
    expect(rows.some(row => row.includes("VerifiedToken"))).toBe(true);
    expect(rows.some(row => row.includes("UnverifiedToken"))).toBe(false);
  });

  it("shows all tradable tokens when the toggle is switched on and hides unverified when switched off", () => {
    renderContainer();

    fireEvent.click(getToggle());
    expect(useGetTradableTokens).toHaveBeenLastCalledWith(true);
    expect(getRenderedTokenRows()).toEqual(["UnverifiedToken (UNV)", "VerifiedToken (VER)"]);

    fireEvent.click(getToggle());
    expect(getRenderedTokenRows()).toEqual(["VerifiedToken (VER)"]);
  });

  it("keeps the table loading instead of empty until the tradable list has been fetched", () => {
    useGetTradableTokens.mockReturnValue({ data: undefined, error: null, isFetched: false });
    const loading = renderContainer();

    expect(screen.queryByText("Main:tokenList.emptyText")).not.toBeInTheDocument();
    loading.unmount();

    useGetTradableTokens.mockReturnValue({ data: { tokens: [] }, error: null, isFetched: true });
    renderContainer();

    expect(screen.getByText("Main:tokenList.emptyText")).toBeInTheDocument();
  });

  it.each([
    [TABLE_HEAD.PRICE, { usd: "12090.09" }, { usd: "2" }],
    [
      TABLE_HEAD.PRICE_OF_1D,
      { pricesBefore: { latestPrice: "14", price1d: "1" } },
      { pricesBefore: { latestPrice: "1", price1d: "2" } },
    ],
  ])("sorts %s by raw value in both directions, including missing data", (head, large, small) => {
    useGetTradableTokens.mockReturnValue({
      data: { tokens: [missingPriceToken, unverifiedToken, verifiedToken] },
      isFetched: true,
    });
    useGetAllTokenPrices.mockReturnValue({ data: { [verifiedToken.path]: large, [unverifiedToken.path]: small } });
    renderContainer();

    fireEvent.click(screen.getByText(head));
    const descending = ["VerifiedToken (VER)", "UnverifiedToken (UNV)", "NoPriceToken (NPR)"];
    expect(getRenderedTokenRows()).toEqual(descending);
    fireEvent.click(screen.getByText(head));
    expect(getRenderedTokenRows()).toEqual([...descending].reverse());
  });

  it("sorts and paginates keyword matches and resets the page when either filter changes", () => {
    const tokens = ["Match A", "Match B", "Match C", "Match D", "Other E", "Other F", "Other G"].map((name, i) =>
      makeToken({
        name,
        path: i === 3 ? "ugnot" : `gno.land/r/demo/token${i}`,
        type: i === 3 ? "Native" : "GRC20",
      }),
    );
    useGetTradableTokens.mockReturnValue({ data: { tokens }, isFetched: true });
    useGetAllTokenPrices.mockReturnValue({
      data: Object.fromEntries(
        tokens.map((token, i) => [
          token.path === "ugnot" ? "gno.land/r/demo/wugnot" : token.path,
          { usd: String(i + 1) },
        ]),
      ),
    });
    renderContainer();

    fireEvent.click(screen.getByText(TABLE_HEAD.PRICE));
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.change(screen.getByPlaceholderText("Main:search"), { target: { value: "MATCH" } });
    expect(screen.queryByRole("button", { name: "3" })).not.toBeInTheDocument();
    expect(getRenderedTokenRows()).toEqual(["Match D (TKN)", "Match C (TKN)", "Match B (TKN)"]);

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(getRenderedTokenRows()).toEqual(["Match A (TKN)"]);
    fireEvent.click(screen.getByRole("button", { name: "GRC20" }));
    expect(getRenderedTokenRows()).toEqual(["Match C (TKN)", "Match B (TKN)", "Match A (TKN)"]);
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
  });
});
