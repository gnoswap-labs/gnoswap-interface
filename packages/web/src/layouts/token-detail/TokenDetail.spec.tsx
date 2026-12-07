import { render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { useGetToken } from "@query/token";

import TokenDetail from "./TokenDetail";

const mockTokenSwapContainer = jest.fn(() => <div data-testid="token-swap" />);

jest.mock("next-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getTokenPath: () => "gno.land/r/demo/token", push: jest.fn() }),
}));
jest.mock("@query/token", () => ({ useGetToken: jest.fn() }));
jest.mock("@components/common/footer/Footer", () => () => null);
jest.mock("@containers/breadcrumbs-container/BreadcrumbsContainer", () => () => null);
jest.mock("@containers/header-container/HeaderContainer", () => () => null);
jest.mock("./components/trending-cryptos/TrendingCryptos", () => () => null);
jest.mock("./containers/best-pools-container/BestPoolsContainer", () => function BestPools() {
  return <div data-testid="best-pools" />;
});
jest.mock("./containers/gainer-and-loser-container/GainerAndLoserContainer", () => () => null);
jest.mock("./containers/token-chart-container/TokenChartContainer", () => () => null);
jest.mock("./containers/token-description-container/TokenDescriptionContainer", () => () => null);
jest.mock("./containers/token-info-content-container/TokenInfoContentContainer", () => () => null);
jest.mock("./containers/token-swap-container/TokenSwapContainer", () => () => mockTokenSwapContainer());
jest.mock("./containers/trending-crypto-card-list-container/TrendingCryptoCardListContainer", () => () => null);

const mockedUseGetToken = useGetToken as jest.Mock;

const token = { path: "gno.land/r/demo/token", symbol: "TKN", displaySymbol: "TKN" };

const renderDetail = () =>
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <TokenDetail />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("TokenDetail trading cards", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ["tradable", { ...token, tradable: true }],
    ["from an API that does not report tradability yet", token],
  ])("offers swap for a token that is %s", (_label, data) => {
    mockedUseGetToken.mockReturnValue({ data, isLoading: false });

    const { container } = renderDetail();

    expect(screen.getAllByTestId("token-swap")).toHaveLength(2);
    expect(screen.getByTestId("best-pools")).toBeInTheDocument();
    expect(container.querySelector(".swap-tablet")).toBeInTheDocument();
    expect(container.querySelector(".right-section .swap")).toBeInTheDocument();
  });

  it("leaves swap out entirely for a token that is not tradable, keeping the rest of the page", () => {
    mockedUseGetToken.mockReturnValue({ data: { ...token, tradable: false }, isLoading: false });

    const { container } = renderDetail();

    expect(mockTokenSwapContainer).not.toHaveBeenCalled();
    expect(container.querySelector(".swap-tablet")).not.toBeInTheDocument();
    expect(container.querySelector(".right-section .swap")).not.toBeInTheDocument();
    expect(screen.queryByTestId("best-pools")).not.toBeInTheDocument();
    expect(container.querySelector(".best-pools")).not.toBeInTheDocument();
  });

  it("never shows swap while the metadata loads, whichever way it resolves", () => {
    mockedUseGetToken.mockReturnValue({ data: undefined, isLoading: true });
    const { rerender } = renderDetail();
    expect(mockTokenSwapContainer).not.toHaveBeenCalled();
    expect(screen.queryByTestId("best-pools")).not.toBeInTheDocument();

    mockedUseGetToken.mockReturnValue({ data: { ...token, tradable: false }, isLoading: false });
    rerender(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <TokenDetail />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

    expect(mockTokenSwapContainer).not.toHaveBeenCalled();
    expect(screen.queryByTestId("token-swap")).not.toBeInTheDocument();
  });

  it("adds swap once the metadata confirms the token is tradable", () => {
    mockedUseGetToken.mockReturnValue({ data: undefined, isLoading: true });
    const { rerender } = renderDetail();
    expect(screen.queryByTestId("token-swap")).not.toBeInTheDocument();

    mockedUseGetToken.mockReturnValue({ data: { ...token, tradable: true }, isLoading: false });
    rerender(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <TokenDetail />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

    expect(screen.getAllByTestId("token-swap")).toHaveLength(2);
    expect(screen.getByTestId("best-pools")).toBeInTheDocument();
  });
});
