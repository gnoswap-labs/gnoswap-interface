import { render, screen, within } from "@testing-library/react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import SelectStakeResult from "./SelectStakeResult";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => ({ data: {} }) }));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const position = (positionUsdValue: string | null | undefined, stakingApr = "0"): PoolPositionModel =>
  ({
    positionUsdValue,
    pool: { ...initialPool, stakingApr },
    tokenABalance: "0",
    tokenBBalance: "0",
  }) as PoolPositionModel;

const renderSelection = (positions: PoolPositionModel[]) =>
  render(
    <GnoswapThemeProvider>
      <SelectStakeResult positions={positions} />
    </GnoswapThemeProvider>,
  );

const totalAmount = () => within(screen.getByText("StakePosition:totalAmt").parentElement!);

it("shows the complete USD sum above JavaScript integer precision", () => {
  renderSelection([position("9007199254740992"), position("1")]);
  expect(totalAmount().getByText("$9,007,199,254,740,993")).toBeInTheDocument();
});

it.each(["0", "", null, undefined])("keeps an unavailable or zero selection total as a dash", value => {
  renderSelection([position(value)]);
  expect(totalAmount().getByText("-")).toBeInTheDocument();
});

it("retains a known total when another selected position has no USD value", () => {
  renderSelection([position("1.25"), position(undefined)]);
  expect(totalAmount().getByText("$1.25")).toBeInTheDocument();
});

it("displays the exact weighted APR including a non-incentivized position", () => {
  renderSelection([position("1", "0.7"), position("1", "0.1"), position("2")]);
  expect(screen.getByText("0.06% ~ 0.20%")).toBeInTheDocument();
});
