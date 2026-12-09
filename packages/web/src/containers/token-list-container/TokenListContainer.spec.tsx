import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";

import TokenListContainer from "./TokenListContainer";

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@query/token", () => ({
  useGetAllTokenPrices: jest.fn(),
  useGetTokens: jest.fn(),
  useGetTradableTokens: jest.fn(),
}));

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({
    wugnotPath: "gno.land/r/demo/wugnot",
    getGnotPath: (token: unknown) => token ?? {},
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

jest.mock("@hooks/common/use-click-outside", () => ({
  __esModule: true,
  default: () => [{ current: null }, false, jest.fn()],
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
const { useGetAllTokenPrices, useGetTokens, useGetTradableTokens } = require("@query/token");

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

const nonTradableToken = makeToken({
  path: "gno.land/r/demo/nontradable",
  name: "NonTradableToken",
  symbol: "NTD",
  priceID: "gno.land/r/demo/nontradable",
  isVerified: true,
  tradable: false,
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
    // The API list without a filter keeps every token, including the ones that cannot be traded.
    useGetTokens.mockImplementation((showUnverified: boolean) => ({
      data: {
        tokens: showUnverified ? [verifiedToken, unverifiedToken, nonTradableToken] : [verifiedToken, nonTradableToken],
      },
    }));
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

  it("shows all tokens when the toggle is switched on", () => {
    renderContainer();

    fireEvent.click(getToggle());

    const rows = getRenderedTokenRows();
    expect(useGetTradableTokens).toHaveBeenLastCalledWith(true);
    expect(rows.some(row => row.includes("VerifiedToken"))).toBe(true);
    expect(rows.some(row => row.includes("UnverifiedToken"))).toBe(true);
  });

  it("hides unverified tokens again when the toggle is switched back off", () => {
    renderContainer();

    fireEvent.click(getToggle());
    fireEvent.click(getToggle());

    const rows = getRenderedTokenRows();
    expect(rows.some(row => row.includes("VerifiedToken"))).toBe(true);
    expect(rows.some(row => row.includes("UnverifiedToken"))).toBe(false);
  });

  it("lists only tradable tokens, whether or not unverified tokens are shown", () => {
    renderContainer();
    expect(getRenderedTokenRows().some(row => row.includes("NonTradableToken"))).toBe(false);

    fireEvent.click(getToggle());
    expect(getRenderedTokenRows().some(row => row.includes("NonTradableToken"))).toBe(false);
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
});
