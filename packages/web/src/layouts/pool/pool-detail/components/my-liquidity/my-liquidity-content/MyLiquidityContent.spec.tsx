import { fireEvent, render, within } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import type { ComponentProps, ReactNode } from "react";

import { initialPool } from "@models/pool/pool-model";
import {
  PortfolioRewardSectionModel,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";

import MyLiquidityContent from "./MyLiquidityContent";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children, FloatingContent }: { children: ReactNode; FloatingContent?: ReactNode }) => (
    <>
      {children}
      {FloatingContent}
    </>
  ),
}));

const usdc: TokenModel = {
  path: "gno.land/r/demo/usdc",
  priceID: "USDC",
  type: "GRC20",
  chainId: "test",
  createdAt: "",
  name: "USDC",
  symbol: "USDC",
  displaySymbol: "USDC",
  logoURI: "",
  decimals: 6,
};
const atom: TokenModel = {
  ...usdc,
  path: "gno.land/r/demo/atom",
  priceID: "ATOM",
  symbol: "ATOM",
  displaySymbol: "ATOM",
  decimals: 18,
};
const reward = (tokenPath: string, amount: string, decimals: number, usdValue: string): PortfolioRewardTokenModel => ({
  tokenPath,
  amount,
  decimals,
  usdValue,
  usdCoverage: "UNKNOWN",
  claimTargetIds: [],
});
const section = (
  type: PortfolioRewardSectionType,
  usdValue: string | null,
  tokens: PortfolioRewardTokenModel[],
): PortfolioRewardSectionModel => ({
  section: type,
  usdValue,
  usdCoverage: usdValue === null ? "NONE" : tokens.length === 0 ? "COMPLETE" : "UNKNOWN",
  tokens,
});
// Like the merged result of the section queries: only the sections that loaded are present. The bucket total is a
// sentinel, because the pool total must come from the sections themselves.
const rewardsOf = (...sections: PortfolioRewardSectionModel[]): PortfolioRewardsModel => ({
  claimable: { usdValue: "0", usdCoverage: "COMPLETE", sections: [] },
  claimed: { usdValue: "999", usdCoverage: "PARTIAL", sections },
  claimTargets: [],
});
const swapFees = section("SWAP_FEES", "12", [
  reward(usdc.path, "123456789", 6, "10"),
  reward(atom.path, "1230000000000000000", 18, "2"),
]);
const stakingRewards = section("POSITION_STAKING_REWARDS", "12", [
  reward(usdc.path, "4000000", 6, "5"),
  reward("gno.land/r/demo/delisted", "9000000", 6, "7"),
]);
const rewards = rewardsOf(swapFees, stakingRewards);
const position: PoolPositionModel = {
  id: 1,
  lpTokenId: "1",
  poolPath: "pool",
  owner: "g1owner",
  staked: false,
  tickLower: 0,
  tickUpper: 1,
  liquidity: BigInt(0),
  tokenABalance: "0",
  tokenBBalance: "0",
  positionUsdValue: "0",
  unclaimedFeeAAmount: "0",
  unclaimedFeeBAmount: "0",
  apr: "0",
  stakedAt: "",
  rewards: [],
  claimedRewards: [{ rewardType: "SWAP_FEE", rewardToken: { ...usdc, rewardType: "SWAP_FEE" }, claimedAmount: "999" }],
  totalClaimedUsd: "999",
  closed: false,
  usdValue: 0,
  tokenUri: "",
  totalDailyRewardsUsd: "0",
  stakedUsdValue: "0",
  feeTier: "FEE_3000",
  pool: { ...initialPool, tokenA: usdc, tokenB: atom },
};
const baseProps: ComponentProps<typeof MyLiquidityContent> = {
  connected: true,
  positions: [],
  breakpoint: DEVICE_TYPE.WEB,
  isDisabledButton: false,
  claimAll: jest.fn(),
  loadingTransactionClaim: false,
  isOtherPosition: false,
  isLoadingPositionsById: false,
  tokenPrices: {},
  isSwitchNetwork: false,
  tokens: [usdc, atom],
  positionRewards: rewards,
  isLoadingPositionRewards: false,
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <JotaiProvider>
    <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
  </JotaiProvider>
);

describe("MyLiquidityContent cumulative claims", () => {
  it("shows captured totals and all tooltip rows for a wallet with no open positions or current prices", () => {
    const { container } = render(<MyLiquidityContent {...baseProps} />, { wrapper });
    const claimedSection = container.querySelectorAll("section")[1];
    const claimed = within(claimedSection);

    expect(claimed.getByText("$24")).toBeInTheDocument();
    expect(claimed.getByText("123.456789")).toBeInTheDocument();
    expect(claimed.getByText("1.23")).toBeInTheDocument();
    // A token missing from the token list keeps the amount, because the API reports its decimals.
    const delistedRow = claimed.getByText("delisted", { selector: "span.position" }).closest(".list");
    expect(delistedRow?.lastElementChild).toHaveTextContent(/^9$/);
    expect(baseProps.claimAll).not.toHaveBeenCalled();
    expect(within(container).queryByRole("button", { name: "Pool:position.card.btn.claimAll" })).toBeNull();
    // Staking rewards arrive with internal and external rewards combined, so no provenance is claimed.
    expect(Array.from(claimedSection.querySelectorAll(".list > .title"), title => title.textContent)).toEqual([
      "business:rewardType.swap_fee",
      "$12",
      "Pool:position.card.reward",
      "$12",
    ]);
    expect(claimed.queryByText("business:rewardType.internal_reward")).toBeNull();
    expect(claimed.queryByText("business:rewardType.external_reward")).toBeNull();
  });

  it.each([false, true])("orders claimed and claimable by pool and keeps historical rows (closed=%s)", closed => {
    const extraToken: TokenModel = {
      ...usdc,
      path: "gno.land/r/demo/extra",
      priceID: usdc.priceID,
      symbol: "EXTRA",
      displaySymbol: "EXTRA",
    };
    const summary = rewardsOf(
      section("SWAP_FEES", "19", [
        reward("gno.land/r/demo/orphan", "9000000", 6, "4"),
        reward(atom.path, "1230000000000000000", 18, "2"),
        reward(extraToken.path, "2000000", 6, "3"),
        reward(usdc.path, "123456789", 6, "10"),
      ]),
      stakingRewards,
    );
    const { container } = render(
      <MyLiquidityContent
        {...baseProps}
        tokens={[usdc, atom, extraToken]}
        positionRewards={summary}
        positions={[
          {
            ...position,
            closed,
            rewards: [atom, usdc].map(token => ({
              rewardToken: { ...token, rewardType: "SWAP_FEE" as const },
              totalAmount: "1000000",
              claimableAmount: "1000000",
              claimableUsd: "3",
              apr: null,
            })),
          },
        ]}
      />,
      { wrapper },
    );
    const claimedSection = container.querySelectorAll("section")[1];
    const claimableSection = container.querySelectorAll("section")[2];

    expect(Array.from(claimedSection.querySelectorAll(".coin-info .position"), row => row.textContent)).toEqual([
      "USDC",
      "ATOM",
      "EXTRA",
      "orphan",
      "USDC",
      "delisted",
    ]);
    expect(Array.from(claimableSection.querySelectorAll(".coin-info .position"), row => row.textContent)).toEqual([
      "USDC",
      "ATOM",
    ]);
    expect(claimedSection.querySelector(".content-value")).toHaveTextContent("$31");
    expect(within(claimedSection).getAllByText("$19")).toHaveLength(2);
    expect(within(claimedSection).getAllByText("$12")).toHaveLength(2);
    expect(within(claimedSection).getByText("123.456789")).toBeInTheDocument();
    expect(within(claimedSection).getByText("1.23")).toBeInTheDocument();
    expect(within(claimedSection).getByText("EXTRA", { selector: "span.position" }).closest(".list")).toHaveTextContent(
      "2",
    );
    expect(
      within(claimedSection).getByText("orphan", { selector: "span.position" }).closest(".list")?.lastElementChild,
    ).toHaveTextContent(/^9$/);
  });

  it("keeps cumulative claims stable when list pagination, closed positions, and live prices change", () => {
    const { container, rerender } = render(<MyLiquidityContent {...baseProps} positions={[position]} />, { wrapper });
    const claimedSection = container.querySelectorAll("section")[1];
    expect(within(claimedSection).getByText("$24")).toBeInTheDocument();

    rerender(
      <MyLiquidityContent
        {...baseProps}
        positions={[position, { ...position, id: 2, closed: true, totalClaimedUsd: "10000" }]}
        tokenPrices={
          { USDC: { usd: "999999" }, ATOM: { usd: "888888" } } as unknown as ComponentProps<
            typeof MyLiquidityContent
          >["tokenPrices"]
        }
      />,
    );

    expect(within(claimedSection).getByText("$24")).toBeInTheDocument();
    expect(within(claimedSection).getByText("123.456789")).toBeInTheDocument();
    expect(within(claimedSection).queryByText("$999")).toBeNull();
  });

  it("does not replace a failed historical summary with loaded position claims", () => {
    const { container } = render(<MyLiquidityContent {...baseProps} positions={[position]} positionRewards={null} />, {
      wrapper,
    });
    const claimedSection = container.querySelectorAll("section")[1];
    expect(claimedSection.querySelector(".content-value")).toHaveTextContent("-");
    expect(within(claimedSection).queryByText("$999")).toBeNull();
    expect(within(claimedSection).queryByText("USDC")).toBeNull();
  });

  it("shows only the section that loaded and never presents it as the total", () => {
    const { container } = render(<MyLiquidityContent {...baseProps} positionRewards={rewardsOf(swapFees)} />, {
      wrapper,
    });
    const claimedSection = container.querySelectorAll("section")[1];

    expect(claimedSection.querySelector(".content-value")).toHaveTextContent(/^-$/);
    expect(Array.from(claimedSection.querySelectorAll(".apr-value"), value => value.textContent)).toEqual(["$12", "-"]);
    // The breakdown belongs to the unavailable total.
    expect(claimedSection.querySelector(".coin-info")).toBeNull();
    expect(within(claimedSection).queryByText("$999")).toBeNull();
  });

  it("keeps a claimed section without a USD valuation unavailable instead of zero", () => {
    const unvalued = section("SWAP_FEES", null, [reward(usdc.path, "123456789", 6, "0")]);
    const { container } = render(
      <MyLiquidityContent {...baseProps} positionRewards={rewardsOf(unvalued, stakingRewards)} />,
      { wrapper },
    );
    const claimedSection = container.querySelectorAll("section")[1];

    expect(claimedSection.querySelector(".content-value")).toHaveTextContent(/^-$/);
    expect(Array.from(claimedSection.querySelectorAll(".apr-value"), value => value.textContent)).toEqual(["-", "$12"]);
    expect(Array.from(claimedSection.querySelectorAll(".list > .title"), title => title.textContent)).toEqual([
      "business:rewardType.swap_fee",
      "-",
      "Pool:position.card.reward",
      "$12",
    ]);
    expect(within(claimedSection).getByText("123.456789")).toBeInTheDocument();
  });

  it("loads historical claims independently of the position list", () => {
    const { container, rerender } = render(<MyLiquidityContent {...baseProps} isLoadingPositionsById />, { wrapper });
    const claimedSection = container.querySelectorAll("section")[1];
    expect(within(claimedSection).getByText("$24")).toBeInTheDocument();

    rerender(<MyLiquidityContent {...baseProps} positionRewards={null} isLoadingPositionRewards />);
    expect(claimedSection.querySelector(".content-value")).toBeNull();
    expect(within(claimedSection).queryByText("$24")).toBeNull();
  });

  it("distinguishes a successful empty history from an unavailable history", () => {
    const emptyRewards = rewardsOf(section("SWAP_FEES", "0", []), section("POSITION_STAKING_REWARDS", "0", []));
    const { container } = render(<MyLiquidityContent {...baseProps} positionRewards={emptyRewards} />, { wrapper });
    expect(container.querySelectorAll("section")[1].querySelector(".content-value")).toHaveTextContent("$0");
  });

  it("keeps Claim All driven by current open positions when the historical request fails", () => {
    const claimAll = jest.fn();
    const openPosition: PoolPositionModel = {
      ...position,
      rewards: [
        {
          rewardToken: { ...usdc, rewardType: "SWAP_FEE" },
          totalAmount: "1000000",
          claimableAmount: "1000000",
          claimableUsd: "3",
          apr: null,
        },
      ],
    };
    const { container } = render(
      <MyLiquidityContent
        {...baseProps}
        positions={[openPosition]}
        positionRewards={null}
        claimAll={claimAll}
        tokenPrices={
          { USDC: { usd: "3" }, ATOM: { usd: "1" } } as unknown as ComponentProps<
            typeof MyLiquidityContent
          >["tokenPrices"]
        }
      />,
      { wrapper },
    );
    const button = within(container).getByRole("button", { name: "Pool:position.card.btn.claimAll" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(claimAll).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("section")[1].querySelector(".content-value")).toHaveTextContent("-");
  });
});

it.each(["1.123456789", "1.000000123"])(
  "preserves token B balance %s in the balance tooltip when token A has six decimals",
  tokenBBalance => {
    const tokenB = { ...atom, decimals: 9 };
    const mixedDecimalPosition = {
      ...position,
      tokenABalance: "2.654321",
      tokenBBalance,
      pool: { ...position.pool, tokenB },
    };
    const { container } = render(
      <MyLiquidityContent {...baseProps} positions={[mixedDecimalPosition]} tokens={[usdc, tokenB]} />,
      { wrapper },
    );
    expect(within(container).getByText(tokenBBalance, { exact: true })).toBeInTheDocument();
    expect(within(container).getByText("2.654321", { exact: true })).toBeInTheDocument();
  },
);

it("sums position balances and claimable rewards exactly before formatting", () => {
  const positions = ["0.7", "0.1"].map((value, index) => ({
    ...position,
    id: index + 1,
    positionUsdValue: value,
    usdValue: Number(value),
    tokenABalance: value,
    tokenBBalance: value,
    rewards: [
      {
        rewardToken: { ...usdc, rewardType: "SWAP_FEE" as const },
        totalAmount: value,
        claimableAmount: value,
        claimableUsd: value,
        apr: null,
      },
    ],
  }));
  const { container } = render(
    <MyLiquidityContent
      {...baseProps}
      positions={positions}
      tokenPrices={
        { USDC: { usd: "1" }, ATOM: { usd: "1" } } as unknown as ComponentProps<
          typeof MyLiquidityContent
        >["tokenPrices"]
      }
    />,
    { wrapper },
  );
  const [balanceSection, , claimableSection] = container.querySelectorAll("section");

  expect(balanceSection.querySelector(".content-value")).toHaveTextContent("$0.8");
  expect(balanceSection).toHaveTextContent("0.8");
  expect(balanceSection).not.toHaveTextContent("0.799999");
  expect(claimableSection.querySelector(".content-value")).toHaveTextContent("$0.8");
  const rewardRow = within(claimableSection).getByText("USDC", { selector: "span.position" }).closest(".list");
  expect(rewardRow).toHaveTextContent("0.8");
});

it.each([
  ["", "-"],
  ["0", "$0"],
])("distinguishes a missing claimable USD value from zero (%s)", (claimableUsd, expected) => {
  const { container } = render(
    <MyLiquidityContent
      {...baseProps}
      positions={[
        {
          ...position,
          rewards: [
            {
              rewardToken: { ...usdc, rewardType: "SWAP_FEE" },
              totalAmount: "1",
              claimableAmount: "1",
              claimableUsd,
              apr: null,
            },
          ],
        },
      ]}
      tokenPrices={
        { USDC: { usd: "1" }, ATOM: { usd: "1" } } as unknown as ComponentProps<
          typeof MyLiquidityContent
        >["tokenPrices"]
      }
    />,
    { wrapper },
  );

  expect(container.querySelectorAll("section")[2].querySelector(".content-value")).toHaveTextContent(expected);
});
