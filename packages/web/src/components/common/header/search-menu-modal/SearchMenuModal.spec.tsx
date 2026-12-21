import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";

import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { swapExtensions } from "@resources/swap-extension";
import { TokenState } from "@states/index";
import { DEVICE_TYPE } from "@styles/media";

import SearchMenuModal, { Token } from "./SearchMenuModal";

const mockGetGnoscanUrl = jest.fn(() => "https://gnoscan.io/");
const mockGetRealmUrl = jest.fn((path: string) => `https://gnoscan.io/realms/details?path=${path}`);
const mockGetTokenUrl = jest.fn((path: string) => `https://gnoscan.io/tokens/${path}`);

jest.mock("@hooks/common/use-gnoscan-url", () => ({
  useGnoscanUrl: () => ({
    getGnoscanUrl: mockGetGnoscanUrl,
    getRealmUrl: mockGetRealmUrl,
    getTokenUrl: mockGetTokenUrl,
  }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("SearchMenuModal Component", () => {
  const extension = swapExtensions[0];
  const originToken: Token = {
    path: extension.originTokenPath,
    searchType: "TOKEN",
    token: {
      path: extension.originTokenPath,
      name: "Bubble",
      symbol: extension.originTokenInfo.symbol,
      displaySymbol: extension.originTokenInfo.symbol,
      logoURI: "",
    },
    price: "$0.189",
    priceOf1d: {
      status: MATH_NEGATIVE_TYPE.POSITIVE,
      value: "Today",
    },
    fee: "",
    liquidity: 0,
    isNative: true,
    isLiquid: false,
    priceGradeType: TOKEN_PRICE_GRADE_TYPE.NONE,
  };
  const mockProps = {
    onSearchMenuToggle: jest.fn(),
    search: jest.fn(),
    moveTokenPage: jest.fn(),
    movePoolPage: jest.fn(),
    keyword: "",
    isFetched: true,
    placeholder: "Search",
    tokens: [originToken],
    breakpoint: DEVICE_TYPE.WEB,
    mostLiquidity: [],
    popularTokens: [originToken],
    recents: [],
  };

  const renderSearchMenu = () =>
    render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <SearchMenuModal {...mockProps} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

  it("renders", () => {
    renderSearchMenu();
  });

  it("shows and opens the Bubble origin realm path", () => {
    const open = jest.spyOn(window, "open").mockImplementation();
    const { container } = renderSearchMenu();
    expect(container.querySelector(".token-name")).toHaveTextContent("BUBBLE");

    expect(screen.getByText(extension.originTokenPath.replace(/^gno\.land\//, ""))).toBeInTheDocument();
    fireEvent.click(container.querySelector(".token-path")!);

    expect(mockGetRealmUrl).toHaveBeenCalledWith(extension.originTokenPath);
    expect(open).toHaveBeenCalledWith(
      `https://gnoscan.io/realms/details?path=${extension.originTokenPath}`,
      "_blank",
    );
  });

  it("keeps recent tokens when selecting a pool absent from the token list and routes its exact path", () => {
    const store = createStore();
    const pool: Token = {
      ...originToken,
      path: "gno.land/r/a:gno.land/r/b:3000",
      isLiquid: true,
      fee: "0.3%",
      tokenB: { path: "gno.land/r/b", name: "Other", symbol: "XYZ", displaySymbol: "XYZ", logoURI: "" },
    };
    const movePoolPage = jest.fn();
    render(
      <JotaiProvider store={store}>
        <GnoswapThemeProvider>
          <SearchMenuModal
            {...mockProps}
            keyword="needle"
            tokens={[]}
            popularTokens={[]}
            mostLiquidity={[pool]}
            recents={[originToken]}
            movePoolPage={movePoolPage}
          />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

    fireEvent.click(screen.getByText(`${pool.token.displaySymbol}/XYZ`));

    expect(movePoolPage).toHaveBeenCalledWith(pool.path);
    expect(JSON.parse(store.get(TokenState.recents) || "[]")).toEqual([pool, originToken]);
  });

  it("shows recent tokens while pool data is pending and treats whitespace as an empty search", () => {
    render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <SearchMenuModal
            {...mockProps}
            keyword="   "
            isPoolFetched={false}
            tokens={[]}
            popularTokens={[]}
            mostLiquidity={[]}
            recents={[originToken]}
          />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

    expect(screen.getByText("Modal:search.recentSearch")).toBeInTheDocument();
    expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
  });

  it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("shows cached pools without a blocking error on %s", breakpoint => {
    const pool: Token = {
      ...originToken,
      path: "gno.land/r/a:gno.land/r/b:3000",
      isLiquid: true,
      fee: "0.3%",
      tokenB: { path: "gno.land/r/b", name: "Other", symbol: "XYZ", displaySymbol: "XYZ", logoURI: "" },
    };
    render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <SearchMenuModal
            {...mockProps}
            keyword="bubble"
            breakpoint={breakpoint}
            mostLiquidity={[pool]}
            isPoolFetched
            isPoolError={false}
          />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
    expect(screen.getByText(`${pool.token.displaySymbol}/XYZ`)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("shows pool retry without hiding tokens on %s", breakpoint => {
    const retry = jest.fn();
    const { rerender } = render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <SearchMenuModal {...mockProps} keyword="bubble" breakpoint={breakpoint} isPoolFetched={false} isPoolError onRetryPools={retry} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
    expect(screen.getAllByText("BUBBLE")[0]).toBeInTheDocument();
    expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Swap:dca.poolCheckFailed" }));
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <SearchMenuModal {...mockProps} keyword="bubble" breakpoint={breakpoint} popularTokens={[]} isPoolFetched={false} isPoolError onRetryPools={retry} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
    expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
