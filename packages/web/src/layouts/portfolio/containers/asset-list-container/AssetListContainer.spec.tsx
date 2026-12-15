import React from "react";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { createStore, Provider as JotaiProvider } from "jotai";

import { GNOT_TOKEN_DEFAULT, GNS_TOKEN, WUGNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";

import AssetListContainer from "./AssetListContainer";

jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: jest.fn() }));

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
  useWallet: jest.fn(),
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

jest.mock("@hooks/common/use-prefetch-navigation", () => ({
  usePrefetchNavigation: () => ({ prefetch: jest.fn() }),
}));

jest.mock("@layouts/portfolio/components/asset-list/asset-list-table/asset-info/AssetInfo", () => ({
  __esModule: true,
  default: jest.fn(({ asset }: { asset: { name: string; symbol: string; price: string; balance: string } }) => (
    <div data-testid="asset-row">
      {asset.name} ({asset.symbol}) <span data-testid="asset-price">{asset.price}</span>
      <span data-testid="asset-amount">{asset.balance}</span>
    </div>
  )),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useGetTokens } = require("@query/token");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useTokenData } = require("@hooks/token/data/use-token-data");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { usePositionData } = require("@hooks/pool/data/use-position-data");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useWallet } = require("@hooks/wallet/data/use-wallet");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { default: mockAssetInfo } = require("@layouts/portfolio/components/asset-list/asset-list-table/asset-info/AssetInfo");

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
  [verifiedWithBalance.path]: "100",
  [verifiedZero.path]: "0",
  [unverifiedWithBalance.path]: "50",
  [unverifiedZero.path]: "0",
  [GNOT_TOKEN_DEFAULT.priceID]: "0",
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
      balances: { ugnot: "1" },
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
    useWallet.mockReturnValue({
      connected: true,
      account: { address: "g1tester" },
      availNetwork: true,
      isSwitchNetwork: false,
    });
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

  it("keeps verified assets visible when the unverified response arrives after switching back", async () => {
    const client = new QueryClient();
    let finishUnverified!: () => void;
    const delayed = new Promise<void>(resolve => { finishUnverified = resolve; });
    const getTokens = jest.fn(async (include: boolean) => {
      if (include) await delayed;
      return { tokens: include ? ALL_TEST_TOKENS : [verifiedWithBalance, verifiedZero] };
    });
    (useGnoswapContext as jest.Mock).mockReturnValue({ tokenRepository: { getTokens } });
    useGetTokens.mockImplementation(jest.requireActual("@query/token/use-get-tokens").useGetTokens);
    const view = render(
      <QueryClientProvider client={client}>
        <JotaiProvider store={createStore()}>
          <GnoswapThemeProvider><AssetListContainer /></GnoswapThemeProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );
    await screen.findByText(/VerifiedBal/);
    fireEvent.click(getShowUnverifiedToggle());
    expect(getTokens).toHaveBeenCalledWith(true);
    fireEvent.click(getShowUnverifiedToggle());
    expect(screen.getByText(/VerifiedBal/)).toBeInTheDocument();
    await act(async () => finishUnverified());
    expect(getShowUnverifiedToggle()).not.toBeChecked();
    expect(screen.queryByText(/UnverifiedBal/)).not.toBeInTheDocument();
    fireEvent.click(getShowUnverifiedToggle());
    expect(screen.getByText(/UnverifiedBal/)).toBeInTheDocument();
    view.unmount();
    client.clear();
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
      displayBalanceStringMap,
      balances: { [GNOT_TOKEN_DEFAULT.priceID]: "0", [verifiedZero.priceID]: "0", [verifiedWithBalance.priceID]: "100" },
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

  it.each(["NaN", "Infinity"])("shows an unavailable USD value for an invalid API price %s", price => {
    useTokenData.mockReturnValue({
      displayBalanceStringMap,
      balances: { [verifiedWithBalance.priceID]: "100" },
      tokenPrices: { [verifiedWithBalance.path]: { usd: price } },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    const row = screen.getByText(/VerifiedBal/);
    expect(within(row).getByTestId("asset-amount")).toHaveTextContent("100");
    expect(within(row).getByTestId("asset-price")).toHaveTextContent("-");
  });

  it.each([
    ["unsupported network", { connected: true, account: { address: "g1tester" }, isSwitchNetwork: true }],
    ["disconnected wallet", { connected: false, account: null, isSwitchNetwork: true }],
  ])("does not expose stale balances for %s", (_description, wallet) => {
    useWallet.mockReturnValue(wallet);
    useTokenData.mockReturnValue({
      displayBalanceStringMap,
      balances: { [verifiedWithBalance.priceID]: "100" },
      tokenPrices: { [verifiedWithBalance.path]: { usd: "2" } },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    const row = screen.getByText(/VerifiedBal/);
    expect(within(row).getByTestId("asset-amount")).toHaveTextContent("-");
    expect(within(row).getByTestId("asset-price")).toHaveTextContent("-");
  });

  it("uses each token's path balance before a shared price ID", () => {
    const first = makeToken({ name: "First", path: "first", priceID: "shared", isVerified: true });
    const second = makeToken({ name: "Second", path: "second", priceID: "shared", isVerified: true });
    const unavailable = makeToken({ name: "Unavailable", path: "unavailable", priceID: "shared", isVerified: true });
    setTokens([first, second, unavailable]);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: { first: "1", second: "2", unavailable: null, shared: "2" },
      balances: { shared: "2" },
      tokenPrices: {},
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });

    renderContainer();

    expect(within(screen.getByText(/First/)).getByTestId("asset-amount")).toHaveTextContent("1");
    expect(within(screen.getByText(/Second/)).getByTestId("asset-amount")).toHaveTextContent("2");
    expect(within(screen.getByText(/Unavailable/)).getByTestId("asset-amount")).toHaveTextContent("-");
  });

  it("orders by unrounded USD value instead of rounded display strings", () => {
    const smaller = makeToken({ name: "Smaller", path: "smaller", priceID: "smaller", isVerified: true });
    const larger = makeToken({ name: "Larger", path: "larger", priceID: "larger", isVerified: true });
    setTokens([smaller, larger]);
    useTokenData.mockReturnValue({
      displayBalanceStringMap: { smaller: "9007199254740992", larger: "9007199254740993" },
      balances: { smaller: null, larger: null },
      tokenPrices: { smaller: { usd: "1" }, larger: { usd: "1" } },
      hasBalanceData: true,
      hasTokenPriceData: true,
      isFetched: true,
      updateBalances: jest.fn(),
    });
    renderContainer();
    const rows = getVisibleRows();
    expect(rows.findIndex(row => row?.includes("Larger"))).toBeLessThan(
      rows.findIndex(row => row?.includes("Smaller")),
    );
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
      balances: { [GNOT_TOKEN_DEFAULT.priceID]: "1", [verifiedWithBalance.priceID]: "1" },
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
      balances: { [nativeToken.priceID]: "1123456789", [listedToken.priceID]: "112345678" },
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
        [lowerBalance.priceID]: "1",
        [higherBalance.priceID]: "1",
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
        [zeroBalance.priceID]: "0",
        [tinyBalance.priceID]: "1",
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

      expect(getVisibleRows()).toEqual([expect.stringContaining("(xGNS)")]);

      fireEvent.click(getShowUnverifiedToggle());

      const rows = getVisibleRows();
      expect(rows.some(row => row?.includes(GNOT_TOKEN_DEFAULT.name))).toBe(true);
      expect(rows.some(row => row?.includes(WUGNOT_TOKEN.name))).toBe(true);
      expect(rows.some(row => row?.includes(GNS_TOKEN.name))).toBe(true);
    });
  });
});

describe("fixed xGNS asset", () => {
  const wallet = { connected: true, account: { address: "g1tester" }, availNetwork: true, isSwitchNetwork: false };
  const data = {
    displayBalanceStringMap: {},
    balances: {},
    rawGrc20Balances: [{ path: XGNS_TOKEN.path, amount: "9007199254740993" }],
    isLoadingGrc20Balances: false,
    tokenPrices: {
      [GNS_TOKEN.path]: { pricesBefore: { latestPrice: 2 } },
      [XGNS_TOKEN.path]: { pricesBefore: { latestPrice: 100 } },
    },
    hasBalanceData: true,
    hasTokenPriceData: true,
    isFetched: true,
    updateBalances: jest.fn(),
  };
  const xgnsRow = () => screen.getByText(/\(xGNS\)/);

  beforeEach(() => {
    localStorage.clear();
    useWallet.mockReturnValue(wallet);
    setTokens([]);
    useTokenData.mockReturnValue(data);
  });

  afterEach(() => {
    useWallet.mockReturnValue(wallet);
    jest.clearAllMocks();
  });

  it("uses trusted defaults in fourth position, even without metadata, and preserves raw precision", () => {
    renderContainer();
    const rows = getVisibleRows();
    expect(rows.slice(0, 4)).toEqual([
      expect.stringContaining("(GNOT)"),
      expect.stringContaining(`(${WUGNOT_TOKEN.symbol})`),
      expect.stringContaining("(GNS)"),
      expect.stringContaining("xGNS (xGNS)"),
    ]);
    expect(xgnsRow()).toHaveTextContent("9,007,199,254.740993");
  });

  it("deduplicates xGNS metadata regardless of verification visibility", () => {
    setTokens([{ ...XGNS_TOKEN, isVerified: true }, { ...XGNS_TOKEN, isVerified: false }]);
    useTokenData.mockReturnValue({
      ...data,
      displayBalanceStringMap: { [XGNS_TOKEN.path]: "9007199254.740993" },
      balances: { [XGNS_TOKEN.priceID]: "9007199254740993" },
    });
    renderContainer();
    expect(screen.getAllByText(/\(xGNS\)/)).toHaveLength(1);
    fireEvent.click(getShowUnverifiedToggle());
    expect(screen.getAllByText(/\(xGNS\)/)).toHaveLength(1);
  });

  it("values the receipt using the xGNS quote rather than the GNS quote", () => {
    useTokenData.mockReturnValue({
      ...data,
      rawGrc20Balances: [{ path: XGNS_TOKEN.path, amount: "1500500" }],
    });
    renderContainer();
    expect(xgnsRow()).toHaveTextContent("1.5005");
    expect(xgnsRow()).toHaveTextContent("$150.05");
  });

  it.each([undefined, -1])("shows unknown USD for a nonzero balance without a usable xGNS price (%s)", price => {
    useTokenData.mockReturnValue({
      ...data,
      tokenPrices: { ...data.tokenPrices, [XGNS_TOKEN.path]: { pricesBefore: { latestPrice: price } } },
    });
    renderContainer();
    expect(xgnsRow().querySelector("[data-testid=\"asset-price\"]")).toHaveTextContent("-");
  });

  it("shows zero amount and USD without an xGNS entry or quote", () => {
    useTokenData.mockReturnValue({ ...data, rawGrc20Balances: [], tokenPrices: {}, hasTokenPriceData: false });
    renderContainer();
    expect(xgnsRow().querySelector("[data-testid=\"asset-amount\"]")).toHaveTextContent("0");
    expect(xgnsRow().querySelector("[data-testid=\"asset-price\"]")).toHaveTextContent("$0");
  });

  it("treats a zero xGNS price as a known zero USD value", () => {
    useTokenData.mockReturnValue({
      ...data,
      tokenPrices: { [XGNS_TOKEN.path]: { pricesBefore: { latestPrice: 0 } } },
    });
    renderContainer();
    expect(xgnsRow().querySelector("[data-testid=\"asset-price\"]")).toHaveTextContent("$0");
  });

  it("displays the smallest receipt unit exactly", () => {
    useTokenData.mockReturnValue({
      ...data,
      rawGrc20Balances: [{ path: XGNS_TOKEN.path, amount: "1" }],
    });
    renderContainer();
    expect(xgnsRow().querySelector("[data-testid=\"asset-amount\"]")).toHaveTextContent("0.000001");
  });

  it.each([
    ["disconnected", { connected: false }, {}],
    ["no account", { account: undefined }, {}],
    ["wrong network", { availNetwork: false }, {}],
    ["switching networks", { isSwitchNetwork: true }, {}],
    ["loading", {}, { isLoadingGrc20Balances: true }],
    ["unavailable", {}, { rawGrc20Balances: undefined }],
  ])("hides stale balances when %s", (_label, walletOverride, dataOverride) => {
    useWallet.mockReturnValue({ ...wallet, ...walletOverride });
    useTokenData.mockReturnValue({ ...data, ...dataOverride });
    renderContainer();
    expect(xgnsRow().querySelector("[data-testid=\"asset-amount\"]")).toHaveTextContent("-");
    expect(xgnsRow().querySelector("[data-testid=\"asset-price\"]")).toHaveTextContent("-");
  });

  it("disables transfers only for the xGNS receipt", () => {
    const original = mockAssetInfo.getMockImplementation();
    mockAssetInfo.mockImplementation(
      jest.requireActual("@layouts/portfolio/components/asset-list/asset-list-table/asset-info/AssetInfo").default,
    );
    try {
      renderContainer();
      const receipt = screen.getByText("xGNS", { selector: "strong" }).closest(".name-col")?.parentElement;
      const native = screen
        .getByText(GNOT_TOKEN_DEFAULT.name, { selector: "strong" })
        .closest(".name-col")?.parentElement;
      expect(receipt).not.toBeNull();
      expect(native).not.toBeNull();
      for (const action of ["receive", "send"]) {
        const name = `Wallet:assets.action.${action}`;
        expect(within(receipt as HTMLElement).getByRole("button", { name })).toBeDisabled();
        expect(within(native as HTMLElement).getByRole("button", { name })).toBeEnabled();
      }
    } finally {
      mockAssetInfo.mockImplementation(original);
    }
  });

  it("respects type and search filters", () => {
    renderContainer();
    fireEvent.click(screen.getByText("GRC20"));
    expect(xgnsRow()).toBeInTheDocument();
    expect(screen.queryByText(/\(GNOT\)/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "xgns" } });
    expect(getVisibleRows()).toEqual([expect.stringContaining("(xGNS)")]);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "not-a-token" } });
    expect(screen.queryByText(/\(xGNS\)/)).not.toBeInTheDocument();
  });
});
