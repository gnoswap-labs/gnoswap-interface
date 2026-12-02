import { render, screen } from "@testing-library/react";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import EarnMyPositionNoLiquidity from "./EarnMyPositionNoLiquidity";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { converted?: string }) => options?.converted ?? key,
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    walletBalances: { "token-a": "999999999999999999999" },
    tokens: [{ path: "token-a", priceID: "token-a", decimals: 18 }],
  }),
}));
jest.mock("@query/token", () => ({
  useGetAllTokenPrices: () => ({ data: { "token-a": { pricesBefore: { latestPrice: "1" } } } }),
}));

describe("EarnMyPositionNoLiquidity", () => {
  it("chooses the display unit from the exact total instead of a rounded number", () => {
    render(
      <GnoswapThemeProvider>
        <EarnMyPositionNoLiquidity account={null} highestApr={0} />
      </GnoswapThemeProvider>,
    );
    expect(screen.getByText("$1,000")).toBeInTheDocument();
    expect(screen.queryByText("$1.00K")).not.toBeInTheDocument();
  });
});
