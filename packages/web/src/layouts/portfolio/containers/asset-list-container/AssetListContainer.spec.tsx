import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";

import { GNOT_TOKEN_DEFAULT, GNS_TOKEN, WUGNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";

import AssetListContainer from "./AssetListContainer";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  GNS_TOKEN_PATH: "gno.land/r/gnoswap/gns.GNS",
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/gov/xgns.xGNS",
}));

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

jest.mock("@query/token", () => ({
  useGetTokens: jest.fn(),
}));

jest.mock("@query/address", () => ({
  useGetAvgBlockTime: () => ({ data: { AvgBlockTime: 2.2 } }),
}));

jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: jest.fn(),
}));

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    connected: true,
    account: { address: "g1tester" },
    isSwitchNetwork: false,
  }),
}));

jest.mock("@hooks/pool/data/use-position-data", () => ({
  usePositionData: jest.fn(),
}));

jest.mock("@hooks/wallet/data/useSendAsset", () => ({
  __esModule: true,
  default: () => ({ isConfirm: false, setIsConfirm: jest.fn(), onSubmit: jest.fn() }),
}));

jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithTokenPath: jest.fn() }),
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

jest.mock("@hooks/common/use-prevent-scroll", () => ({
  usePreventScroll: jest.fn(),
}));

jest.mock("@layouts/portfolio/components/asset-list/asset-list-table/asset-info/AssetInfo", () => ({
  __esModule: true,
  default: ({
    asset,
  }: {
    asset: { name: string; symbol: string; price: string; balance: string; isReadOnly?: boolean };
  }) => (
    <div data-testid="asset-row" data-read-only={String(!!asset.isReadOnly)}>
      {asset.name} ({asset.symbol}) <span data-testid="asset-price">{asset.price}</span>
      <span data-testid="asset-amount">{asset.balance}</span>
    </div>
  ),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useGetTokens } = require("@query/token");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useTokenData } = require("@hooks/token/data/use-token-data");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { usePositionData } = require("@hooks/pool/data/use-position-data");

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

const verifiedWithBalance = makeToken({
  path: "gno.land/r/demo/verified-balance",
  name: "VerifiedBal",
  symbol: "VBAL",
  priceID: "gno.land/r/demo/verified-balance",
  isVerified: true,
});

const verifiedZero = makeToken({
  path: "gno.land/r/demo/verified-zero",
  name: "VerifiedZero",
  symbol: "VZERO",
  priceID: "gno.land/r/demo/verified-zero",
  isVerified: true,
});

const unverifiedWithBalance = makeToken({
  path: "gno.land/r/demo/unverified-balance",
  name: "UnverifiedBal",
  symbol: "UBAL",
  priceID: "gno.land/r/demo/unverified-balance",
  isVerified: false,
});

const unverifiedZero = makeToken({
  path: "gno.land/r/demo/unverified-zero",
  name: "UnverifiedZero",
  symbol: "UZERO",
  priceID: "gno.land/r/demo/unverified-zero",
  isVerified: false,
});

const ALL_TEST_TOKENS = [verifiedWithBalance, verifiedZero, unverifiedWithBalance, unverifiedZero];

const displayBalanceStringMap: Record<string, string> = {
  [verifiedWithBalance.priceID]: "100",
  [unverifiedWithBalance.priceID]: "50",
};

const renderContainer = () =>
  render(
    <JotaiProvider store={createStore()}>
      <GnoswapThemeProvider>
        <AssetListContainer />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

const setTokens = (tokens: TokenModel[]) => {
  useGetTokens.mockImplementation((showUnverified: boolean) => ({
    data: { tokens: showUnverified ? tokens : tokens.filter(token => token.isVerified) },
  }));
};

const setBalanceMap = () => {
  useTokenData.mockImplementation((showUnverified: boolean) => {
    void showUnverified;
    return {
      displayBalanceStringMap,
      balances: { ugnot: 1 },
      tokenPrices: {},
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    };
  });
};

const getShowUnverifiedToggle = () => screen.getByLabelText("common:tokenList.showUnverifiedTokens");
const getVisibleRows = () => screen.getAllByTestId("asset-row").map(row => row.textContent);

describe("AssetListContainer unverified token filtering", () => {
  beforeEach(() => {
    localStorage.clear();
    setTokens(ALL_TEST_TOKENS);
    setBalanceMap();
  });

  afterEach(() => {
    jest.clearAllMocks();
    GNOT_TOKEN_DEFAULT.isVerified = true;
    WUGNOT_TOKEN.isVerified = true;
    GNS_TOKEN.isVerified = true;
  });

  it("renders the toggle in OFF state by default and hides unverified assets", () => {
    renderContainer();

    expect(getShowUnverifiedToggle()).not.toBeChecked();
    expect(useGetTokens).toHaveBeenLastCalledWith(false);
    expect(useTokenData).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/VerifiedBal/)).toBeInTheDocument();
    expect(screen.queryByText(/UnverifiedBal/)).not.toBeInTheDocument();
  });

  it("does not request positions while loading assets", () => {
    renderContainer();

    expect(usePositionData).not.toHaveBeenCalled();
  });

  it("shows unverified assets when the toggle is switched on", () => {
    renderContainer();
    fireEvent.click(getShowUnverifiedToggle());

    expect(useGetTokens).toHaveBeenLastCalledWith(true);
    expect(useTokenData).toHaveBeenLastCalledWith(true);
    expect(screen.getByText(/VerifiedBal/)).toBeInTheDocument();
    expect(screen.getByText(/UnverifiedBal/)).toBeInTheDocument();
    expect(screen.getByText(/VerifiedZero/)).toBeInTheDocument();
    expect(screen.getByText(/UnverifiedZero/)).toBeInTheDocument();
  });

  it.each([
    { showUnverified: false, visible: ["VerifiedBal", "VerifiedZero"] },
    { showUnverified: true, visible: ["VerifiedBal", "VerifiedZero", "UnverifiedBal", "UnverifiedZero"] },
  ])("shows zero-balance assets and filters verification ($showUnverified)", ({ showUnverified, visible }) => {
    renderContainer();
    if (showUnverified) fireEvent.click(getShowUnverifiedToggle());

    const rows = getVisibleRows();
    for (const name of ["VerifiedBal", "VerifiedZero", "UnverifiedBal", "UnverifiedZero"]) {
      const shouldShow = visible.includes(name);
      expect(rows.some(row => row?.includes(name))).toBe(shouldShow);
    }
  });
  it("distinguishes failed balance or price queries from known zero", () => {
    const walletData = {
      displayBalanceStringMap: { ...displayBalanceStringMap, [GNOT_TOKEN_DEFAULT.priceID]: "0" },
      balances: { [GNOT_TOKEN_DEFAULT.priceID]: 0, [verifiedZero.priceID]: 0, [verifiedWithBalance.priceID]: 100 },
      tokenPrices: { [verifiedWithBalance.path]: { usd: "2" } },
      isFetched: true,
      updateBalances: jest.fn(),
    };
    useTokenData.mockReturnValue({ ...walletData, hasBalanceData: false, hasTokenPriceData: true });
    const { rerender } = renderContainer();
    const refresh = () =>
      rerender(
        <GnoswapThemeProvider>
          <AssetListContainer />
        </GnoswapThemeProvider>,
      );
    const allPricesUnavailable = () => screen.getAllByTestId("asset-price").every(price => price.textContent === "-");
    expect(allPricesUnavailable()).toBe(true);

    useTokenData.mockReturnValue({ ...walletData, hasBalanceData: true, hasTokenPriceData: false });
    refresh();
    expect(allPricesUnavailable()).toBe(true);

    useTokenData.mockReturnValue({ ...walletData, hasBalanceData: true, hasTokenPriceData: true });
    refresh();
    const rows = getVisibleRows();
    expect(rows.some(row => row?.includes(GNOT_TOKEN_DEFAULT.name) && row.includes("$0"))).toBe(true);
    expect(rows.some(row => row?.includes(verifiedZero.name) && row.includes("$0"))).toBe(true);
    expect(
      screen.getAllByTestId("asset-price").some(price => price.textContent !== "-" && price.textContent !== "$0"),
    ).toBe(true);
  });

  it("keeps type and search filters working with the toggle on", () => {
    renderContainer();
    fireEvent.click(getShowUnverifiedToggle());

    const searchInput = screen.getByRole("textbox");
    fireEvent.change(searchInput, { target: { value: "ubal" } });

    const rows = getVisibleRows();
    expect(rows.some(row => row?.includes("UnverifiedBal"))).toBe(true);
    expect(rows.some(row => row?.includes("VerifiedBal"))).toBe(false);
  });

  it("shows positive USD balances below one cent for both fixed and listed tokens", () => {
    useTokenData.mockReturnValue({
      displayBalanceStringMap: {
        [GNOT_TOKEN_DEFAULT.priceID]: "0.001",
        [verifiedWithBalance.priceID]: "0.001",
      },
      balances: { [GNOT_TOKEN_DEFAULT.priceID]: 1, [verifiedWithBalance.priceID]: 1 },
      tokenPrices: {
        [WUGNOT_TOKEN.path]: { usd: "1" },
        [verifiedWithBalance.path]: { usd: "1" },
      },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    expect(getVisibleRows()).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${GNOT_TOKEN_DEFAULT.name} (${GNOT_TOKEN_DEFAULT.symbol}) <$0.01`),
        expect.stringContaining(`${verifiedWithBalance.name} (${verifiedWithBalance.symbol}) <$0.01`),
      ]),
    );
  });

  it("uses token decimals in the Amount column for both fixed and listed tokens", () => {
    const nativeToken = { ...GNOT_TOKEN_DEFAULT, decimals: 9 };
    const listedToken = { ...verifiedWithBalance, decimals: 8 };
    setTokens([nativeToken, listedToken]);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: {
        [nativeToken.priceID]: "1.123456789",
        [listedToken.priceID]: "1.12345678",
      },
      balances: { [nativeToken.priceID]: 1123456789, [listedToken.priceID]: 112345678 },
      tokenPrices: {},
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    const amounts = screen.getAllByTestId("asset-amount").map(amount => amount.textContent);
    expect(amounts).toEqual(expect.arrayContaining(["1.123456789", "1.12345678"]));
  });

  it("sorts adjacent USD balances above Number.MAX_SAFE_INTEGER without losing precision", () => {
    const lowerBalance = makeToken({
      path: "gno.land/r/demo/lower-balance",
      name: "LowerBalance",
      symbol: "LOW",
      priceID: "gno.land/r/demo/lower-balance",
      isVerified: true,
    });
    const higherBalance = makeToken({
      path: "gno.land/r/demo/higher-balance",
      name: "HigherBalance",
      symbol: "HIGH",
      priceID: "gno.land/r/demo/higher-balance",
      isVerified: true,
    });

    setTokens([lowerBalance, higherBalance]);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: {
        [lowerBalance.priceID]: "9007199254740992",
        [higherBalance.priceID]: "9007199254740993",
      },
      balances: {
        [lowerBalance.priceID]: 1,
        [higherBalance.priceID]: 1,
      },
      tokenPrices: {
        [lowerBalance.path]: { usd: "1" },
        [higherBalance.path]: { usd: "1" },
      },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    const sortedRows = getVisibleRows().filter(row => row?.includes("Balance"));
    expect(sortedRows[0]).toContain("HigherBalance (HIGH)");
    expect(sortedRows[1]).toContain("LowerBalance (LOW)");
  });

  it("sorts positive sub-minimum amounts ahead of zero", () => {
    const zeroBalance = makeToken({
      path: "gno.land/r/demo/zero-balance",
      name: "ZeroBalance",
      symbol: "ZERO",
      priceID: "gno.land/r/demo/zero-balance",
      isVerified: true,
    });
    const tinyBalance = makeToken({
      path: "gno.land/r/demo/tiny-balance",
      name: "TinyBalance",
      symbol: "TINY",
      priceID: "gno.land/r/demo/tiny-balance",
      isVerified: true,
      decimals: 7,
    });

    setTokens([zeroBalance, tinyBalance]);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: {
        [zeroBalance.priceID]: "0",
        [tinyBalance.priceID]: "0.0000001",
      },
      balances: {
        [zeroBalance.priceID]: 0,
        [tinyBalance.priceID]: 1,
      },
      tokenPrices: {},
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();
    fireEvent.click(screen.getByText("Wallet:assets.col.amount"));

    const sortedRows = getVisibleRows().filter(row => row?.includes("Balance"));
    expect(sortedRows[0]).toContain("TinyBalance (TINY)");
    expect(sortedRows[1]).toContain("ZeroBalance (ZERO)");
  });
  describe("fixed core-token fallback entries", () => {
    it("shows core tokens from fixed fallbacks by default because they are verified", () => {
      setTokens([]);
      renderContainer();

      const rows = getVisibleRows();
      expect(rows.some(row => row?.includes(GNOT_TOKEN_DEFAULT.name))).toBe(true);
      expect(rows.some(row => row?.includes(WUGNOT_TOKEN.name))).toBe(true);
      expect(rows.some(row => row?.includes(GNS_TOKEN.name))).toBe(true);
    });

    it("routes fixed fallback entries through the same verification filter", () => {
      setTokens([]);
      GNOT_TOKEN_DEFAULT.isVerified = false;
      WUGNOT_TOKEN.isVerified = false;
      GNS_TOKEN.isVerified = false;

      renderContainer();

      expect(screen.queryAllByTestId("asset-row")).toHaveLength(0);

      fireEvent.click(getShowUnverifiedToggle());

      const rows = getVisibleRows();
      expect(rows.some(row => row?.includes(GNOT_TOKEN_DEFAULT.name))).toBe(true);
      expect(rows.some(row => row?.includes(WUGNOT_TOKEN.name))).toBe(true);
      expect(rows.some(row => row?.includes(GNS_TOKEN.name))).toBe(true);
    });
  });
});

describe("AssetListContainer xGNS row", () => {
  const xGnsMetadata: TokenModel = { ...XGNS_TOKEN, isVerified: true };

  const setWallet = ({
    xGnsAmount,
    tokens = [...ALL_TEST_TOKENS, xGnsMetadata],
    gnsUsd = "2",
  }: {
    xGnsAmount: string | null;
    tokens?: TokenModel[];
    gnsUsd?: string | null;
  }) => {
    setTokens(tokens);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: { ...displayBalanceStringMap, [xGnsMetadata.priceID]: xGnsAmount },
      balances: { ugnot: 1 },
      tokenPrices: gnsUsd === null ? {} : { [GNS_TOKEN.path]: { usd: gnsUsd } },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });
  };

  const getXGnsRows = () => screen.queryAllByTestId("asset-row").filter(row => row.textContent?.includes("(xGNS)"));

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("lists a single read-only xGNS row valued at the GNS price for a positive balance", () => {
    setWallet({ xGnsAmount: "1500.5" });
    renderContainer();

    const rows = getXGnsRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveAttribute("data-read-only", "true");
    expect(rows[0]).toHaveTextContent("1,500.5");
    // 1500.5 xGNS * $2 GNS = $3,001
    expect(rows[0]).toHaveTextContent("$3,001");
  });

  it("does not mark ordinary tokens read-only", () => {
    setWallet({ xGnsAmount: "1" });
    renderContainer();

    const ordinaryRows = screen.getAllByTestId("asset-row").filter(row => !row.textContent?.includes("(xGNS)"));
    expect(ordinaryRows.length).toBeGreaterThan(0);
    expect(ordinaryRows.every(row => row.getAttribute("data-read-only") === "false")).toBe(true);
  });

  it.each([
    { raw: "0.000001", expected: "0.000001" },
    { raw: "123456789012.123456", expected: "123,456,789,012.123456" },
  ])("formats $raw xGNS with the metadata decimals", ({ raw, expected }) => {
    setWallet({ xGnsAmount: raw });
    renderContainer();

    expect(within(getXGnsRows()[0]).getByTestId("asset-amount")).toHaveTextContent(new RegExp(`^${expected}$`));
  });

  it("formats with the decimals of the token metadata rather than assuming 6", () => {
    setWallet({ xGnsAmount: "0.00000001", tokens: [...ALL_TEST_TOKENS, { ...xGnsMetadata, decimals: 8 }] });
    renderContainer();

    expect(within(getXGnsRows()[0]).getByTestId("asset-amount")).toHaveTextContent(/^0\.00000001$/);
  });

  it.each([
    { label: "zero", xGnsAmount: "0" },
    { label: "not loaded", xGnsAmount: null },
  ])("omits the xGNS row, and does not fall back to the generic list, when the balance is $label", ({ xGnsAmount }) => {
    setWallet({ xGnsAmount });
    renderContainer();
    fireEvent.click(getShowUnverifiedToggle());

    expect(getXGnsRows()).toHaveLength(0);
  });

  it("omits the row when the token list carries no xGNS metadata instead of inventing it", () => {
    setWallet({ xGnsAmount: "10", tokens: ALL_TEST_TOKENS });
    renderContainer();

    expect(getXGnsRows()).toHaveLength(0);
  });

  it("shows no value when the GNS price is unavailable", () => {
    setWallet({ xGnsAmount: "10", gnsUsd: null });
    renderContainer();

    expect(within(getXGnsRows()[0]).getByTestId("asset-price")).toHaveTextContent(/^-$/);
  });

  it("applies the keyword filter to the xGNS row", () => {
    setWallet({ xGnsAmount: "10" });
    renderContainer();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "xgns" } });
    expect(getXGnsRows()).toHaveLength(1);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "no-such-token" } });
    expect(getXGnsRows()).toHaveLength(0);
  });
});
