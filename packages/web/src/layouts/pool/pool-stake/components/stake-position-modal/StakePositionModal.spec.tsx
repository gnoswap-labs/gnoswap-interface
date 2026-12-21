import { render, screen, within } from "@testing-library/react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import StakePositionModal from "./StakePositionModal";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: "web", handleBreakpoint: jest.fn() }),
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const position = (positionUsdValue: string | null | undefined, stakingApr = "0"): PoolPositionModel =>
  ({
    positionUsdValue,
    pool: { ...initialPool, stakingApr },
    tickLower: -1,
    tickUpper: 1,
  }) as PoolPositionModel;

const renderModal = (positions: PoolPositionModel[]) =>
  render(
    <GnoswapThemeProvider>
      <StakePositionModal positions={positions} close={jest.fn()} onSubmit={jest.fn()} />
    </GnoswapThemeProvider>,
  );

it("keeps the exact USD sum through the displayed total", () => {
  renderModal([position("1.009999999999999999"), position("0.0000000000000000001")]);
  expect(within(screen.getByText("StakePosition:overview.totalAmt").parentElement!).getByText("$1")).toBeInTheDocument();
});

it.each<[PoolPositionModel[], string]>([
  [[], "$0"],
  [[position("0"), position("")], "$0"],
  [[position(null)], "$0"],
  [[position(undefined)], "-"],
])("preserves the modal total for empty or zero USD values", (positions, expected) => {
  renderModal(positions);
  expect(
    within(screen.getByText("StakePosition:overview.totalAmt").parentElement!).getByText(expected),
  ).toBeInTheDocument();
});

it("displays the exact weighted APR including a non-incentivized position", () => {
  renderModal([position("1", "0.7"), position("1", "0.1"), position("2")]);
  expect(screen.getByText("0.06% ~ 0.20%")).toBeInTheDocument();
});
