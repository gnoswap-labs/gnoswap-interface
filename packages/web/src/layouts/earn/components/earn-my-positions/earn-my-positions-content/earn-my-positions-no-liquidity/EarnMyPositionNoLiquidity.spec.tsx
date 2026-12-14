import { render, screen } from "@testing-library/react";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import EarnMyPositionNoLiquidity from "./EarnMyPositionNoLiquidity";

let mockBalance: string;

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { converted?: string }) => options?.converted ?? key,
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    walletBalances: { "token-a": mockBalance },
    tokens: [{ path: "token-a", priceID: "token-a", decimals: 18 }],
  }),
}));
jest.mock("@query/token", () => ({
  useGetAllTokenPrices: () => ({ data: { "token-a": { pricesBefore: { latestPrice: "1" } } } }),
}));

describe("EarnMyPositionNoLiquidity", () => {
  it.each([
    ["999999999999999999999", "$1,000"],
    ["999999000000000000000000", "$999.99K"],
    ["1000000000000000000000000", "$1.00M"],
    ["999995000000000000000000000", "$999.99M"],
    ["1000000000000000000000000000", "$1.00B"],
    ["1999999999999999999999999999", "$1.99B"],
  ])("formats raw wallet balance %s as %s", (rawBalance, expected) => {
    mockBalance = rawBalance;
    render(
      <GnoswapThemeProvider>
        <EarnMyPositionNoLiquidity account={null} highestApr={0} />
      </GnoswapThemeProvider>,
    );
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
