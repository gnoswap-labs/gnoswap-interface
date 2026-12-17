import { render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";

import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import type { PortfolioRewardBucketModel } from "@models/portfolio/portfolio-rewards-model";
import { DEVICE_TYPE } from "@styles/media";

import WalletBalanceDetail, { type WalletBalanceDetailProps } from "./WalletBalanceDetail";

// Mock @adena-wallet/sdk
jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock("@query/positions/use-get-staked-positions-infinite", () => ({
  useGetStakedPositionsInfinite: () => ({ positions: [] }),
}));

jest.mock("./sateked-positions-tooltip/StakedPositinosTooltipContent", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({
    children,
    FloatingContent,
    forcedClose,
  }: {
    children: ReactNode;
    FloatingContent?: ReactNode;
    forcedClose?: boolean;
  }) => (
    <>
      {children}
      {!forcedClose && FloatingContent}
    </>
  ),
}));

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({
    getGnotPath: (token: TokenModel) => token,
  }),
}));

describe("WalletBalanceDetail Component", () => {
  const usdcToken: TokenModel = {
    path: "gno.land/r/demo/usdc",
    type: "GRC20",
    address: "",
    chainId: "test-chain",
    name: "USDC",
    symbol: "USDC",
    displaySymbol: "USDC",
    decimals: 6,
    logoURI: "",
    createdAt: "",
    priceID: "USDC",
  };

  const atomToken: TokenModel = {
    path: "gno.land/r/demo/atom",
    type: "GRC20",
    address: "",
    chainId: "test-chain",
    name: "ATOM",
    symbol: "ATOM",
    displaySymbol: "ATOM",
    decimals: 18,
    logoURI: "",
    createdAt: "",
    priceID: "ATOM",
  };

  const sections = (
    ["SWAP_FEES", "POSITION_STAKING_REWARDS", "GNS_DELEGATION_REWARDS", "LAUNCHPAD_REWARDS"] as const
  ).map(section => ({ section, usdValue: "0", usdCoverage: "COMPLETE" as const, tokens: [] as never[] }));
  const bucket = (tokenPath: string, amount: string, usdValue: string, decimals = 18): PortfolioRewardBucketModel => ({
    usdValue,
    usdCoverage: "COMPLETE",
    sections: sections.map(section =>
      section.section === "SWAP_FEES"
        ? {
            ...section,
            usdValue,
            tokens: [{ tokenPath, amount, decimals, usdValue, usdCoverage: "COMPLETE", claimTargetIds: [] }],
          }
        : section,
    ),
  });

  const baseProps: WalletBalanceDetailProps = {
    balanceDetailInfo: {
      availableBalance: "324,324.34",
      stakedBalance: "$2,453,251.20",
      stakedGns: "0",
      unstakedLP: "$132,423.34",
      claimableRewards: "1213.23",
      loadingBalance: false,
      loadingPositions: false,
      loadingRewards: false,
      totalClaimedRewards: "1213.23",
    },
    connected: true,
    claimAll: jest.fn(),
    claimControls: {
      isClaiming: false,
      isClaimingAll: false,
      claimingKey: null,
      limitExceeded: false,
      limitedKeys: new Set(),
      limitNotice: 0,
      refreshingTargetIds: new Set(),
      claimAll: jest.fn(),
      claim: jest.fn(),
    },
    breakpoint: DEVICE_TYPE.WEB,
    isSwitchNetwork: false,
    portfolioRewards: null,
    positionSummary: null,
    tokens: [],
    tokenPrices: {},
  };

  const renderWalletBalanceDetail = (props: Partial<WalletBalanceDetailProps> = {}) => {
    return render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <WalletBalanceDetail {...baseProps} {...props} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
  };

  it("WalletBalanceDetail render", () => {
    renderWalletBalanceDetail();
  });

  it("shows both reward breakdowns and offers Claim All only for claimable targets", () => {
    const claimable = bucket(atomToken.path, "1230000000000000000", "3");
    claimable.sections[0].tokens[0].claimTargetIds = ["LP_FEE:position=1"];
    renderWalletBalanceDetail({
      portfolioRewards: {
        claimable,
        claimed: bucket(usdcToken.path, "123456789000000000000", "12"),
        claimTargets: [{ id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] }],
      },
      tokens: [usdcToken, atomToken],
    });

    expect(screen.getByText("123.456789")).toBeInTheDocument();
    expect(screen.getByText("1.23")).toBeInTheDocument();
    expect(screen.getAllByText("Wallet:overral.rewardBreakdown.section.launchpad")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
  });

  it("retains raw reward digits in claimed and claimable tooltips", () => {
    const largeReward = bucket(usdcToken.path, "9007199254740993", "9007199254740993.01", 6);
    renderWalletBalanceDetail({
      tokens: [usdcToken],
      portfolioRewards: { claimed: largeReward, claimable: largeReward, claimTargets: [] },
    });
    expect(screen.getAllByText("9,007,199,254.740993")).toHaveLength(2);
    expect(screen.getAllByText("$9,007,199,254,740,993.01")).toHaveLength(2);
  });

  it("shows unavailable rewards as unknown, without a breakdown or Claim All", () => {
    renderWalletBalanceDetail({
      balanceDetailInfo: { ...baseProps.balanceDetailInfo, claimableRewards: "-", totalClaimedRewards: "-" },
    });

    expect(screen.queryByText("Wallet:overral.rewardBreakdown.section.swapFees")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });

  it("keeps an empty reward history at $0 with nothing to claim", () => {
    const empty = { usdValue: "0", usdCoverage: "COMPLETE" as const, sections };
    renderWalletBalanceDetail({
      balanceDetailInfo: { ...baseProps.balanceDetailInfo, claimableRewards: "0", totalClaimedRewards: "0" },
      portfolioRewards: { claimable: empty, claimed: empty, claimTargets: [] },
    });

    expect(screen.getAllByText("Wallet:overral.rewardBreakdown.section.swapFees")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });
});
