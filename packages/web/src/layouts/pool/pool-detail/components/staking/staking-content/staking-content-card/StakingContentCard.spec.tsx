import { render } from "@testing-library/react";

import { RewardType, StakingPeriodType } from "@constants/option.constant";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { RewardModel } from "@models/position/reward-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";

import StakingContentCard, { SummuryApr } from "./StakingContentCard";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@query/token", () => ({
  useGetAllTokenPrices: () => ({
    data: {
      precise: { usd: "0.999999999999999999" },
      dust: { usd: "0.000001" },
    },
  }),
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const reward = (rewardType: RewardType, priceID: string, totalAmount: string): RewardModel =>
  ({ rewardToken: { rewardType, priceID }, totalAmount }) as RewardModel;

const position = (positionUsdValue: string, rewards: RewardModel[] = []): PoolPositionModel =>
  ({ positionUsdValue, rewards }) as PoolPositionModel;

const renderCard = (summary: boolean, positions: PoolPositionModel[]) => {
  const period: StakingPeriodType = summary ? "MAX" : "5D";
  const props = { period, checkPoints: [period], positions, loading: false };
  return render(
    <GnoswapThemeProvider>
      {summary ? <SummuryApr {...props} breakpoint={DEVICE_TYPE.WEB} /> : <StakingContentCard {...props} />}
    </GnoswapThemeProvider>,
  );
};

it.each<[boolean, string, string]>([
  [false, "1.009999999999999999", "$1"],
  [true, "1.004999999999999999", "$1.00"],
])("keeps precise position and reward totals for summary=%s", (summary, firstValue, expectedTotal) => {
  const { container } = renderCard(summary, [
    position(firstValue, [
      reward("INTERNAL_TIER_1", "precise", "1005000"),
      reward("EXTERNAL_REWARD", "precise", "999999999999"),
    ]),
    position("0.0000000000000000001", [
      reward("INTERNAL_TIER_2", "dust", "0.000001"),
      reward("INTERNAL_REWARD", "missing", "100000000000"),
    ]),
  ]);

  expect(container.querySelector(".price-usd")?.textContent).toBe(expectedTotal);
  expect(container.querySelector(".price-gd-text")?.textContent).toBe("$1.00");
});

it.each([false, true])("preserves missing and zero totals for summary=%s", summary => {
  const { container, rerender } = renderCard(summary, []);
  expect(container.querySelector(".my-staking .price")).toHaveTextContent("-");

  const period: StakingPeriodType = summary ? "MAX" : "5D";
  const card = (positions: PoolPositionModel[]) => {
    const props = { period, checkPoints: [period], positions, loading: false };
    return (
      <GnoswapThemeProvider>
        {summary ? <SummuryApr {...props} breakpoint={DEVICE_TYPE.WEB} /> : <StakingContentCard {...props} />}
      </GnoswapThemeProvider>
    );
  };

  rerender(card([position("1"), position("")]));
  expect(container.querySelector(".price-usd")).toHaveTextContent("-");

  rerender(card([position("0")]));
  expect(container.querySelector(".price-usd")).toHaveTextContent("$0");
  expect(container.querySelector(".price-gd-text")).not.toBeInTheDocument();
});
