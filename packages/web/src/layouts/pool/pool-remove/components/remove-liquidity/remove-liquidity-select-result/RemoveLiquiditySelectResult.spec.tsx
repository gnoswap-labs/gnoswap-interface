import { render, screen } from "@testing-library/react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { PoolPositionModel } from "@models/position/pool-position-model";
import RemoveLiquiditySelectResult from "./RemoveLiquiditySelectResult";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: [
      { token: { symbol: "A", displaySymbol: "A", decimals: 6 }, displayAmount: "<0.01", amountUSD: "$0" },
      { token: { symbol: "B", displaySymbol: "B", decimals: 6 }, displayAmount: "1,234,567", amountUSD: "$1" },
    ],
    unclaimedFees: [],
    totalLiquidityUSD: "$1",
  }),
}));

it("renders the pooled amounts already formatted by usePositionsRewards", () => {
  render(
    <GnoswapThemeProvider>
      <RemoveLiquiditySelectResult positions={[{} as PoolPositionModel]} />
    </GnoswapThemeProvider>,
  );

  expect(screen.getByText("<0.01")).toBeInTheDocument();
  expect(screen.getByText("1,234,567")).toBeInTheDocument();
});
