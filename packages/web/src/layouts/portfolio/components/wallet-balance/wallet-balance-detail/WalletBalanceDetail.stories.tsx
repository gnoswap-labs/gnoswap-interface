import type { Meta, StoryObj } from "@storybook/nextjs";
import { fn } from "@storybook/test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";

import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import {
  PortfolioRewardClaimControls,
  PortfolioRewardClaimExecutor,
  usePortfolioRewardClaimControls,
} from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardsModel,
} from "@models/portfolio/portfolio-rewards-model";
import type { TokenModel } from "@models/token/token-model";
import { GnoswapContext } from "@providers/gnoswap-service-provider/GnoswapServiceProvider";
import { SocialWalletProvider } from "@providers/social-wallet-provider/SocialWalletProvider";
import { DEVICE_TYPE } from "@styles/media";
import { delay } from "@utils/common";

import WalletBalanceDetail, { BalanceDetailInfo, WalletBalanceDetailProps } from "./WalletBalanceDetail";

const GNS_PATH = "gno.land/r/gnoswap/gns";
const USDC_PATH = "gno.land/r/gnoswap/test_token/usdc";
const BUBBLE_PATH = "gno.land/r/gnoswap/test_token/bubble";
const GNOMIC_PATH = "gno.land/r/gnoswap/test_token/gnomic";

const storyToken = (path: string, symbol: string, logoURI = ""): TokenModel => ({
  type: "GRC20",
  chainId: "gnoland1",
  createdAt: "",
  name: symbol,
  path,
  decimals: 6,
  symbol,
  displaySymbol: symbol,
  logoURI,
  priceID: path,
});

const tokens = [
  storyToken(GNS_PATH, "GNS", "/gns.svg"),
  storyToken(USDC_PATH, "USDC"),
  storyToken(BUBBLE_PATH, "BUBBLE"),
  storyToken(GNOMIC_PATH, "GNOMIC"),
];

const lpFee = (positionId: string): PortfolioRewardClaimTarget => ({
  id: `LP_FEE:position=${positionId}`,
  type: "LP_FEE",
  positionId,
});
const lpStaking = (positionId: string): PortfolioRewardClaimTarget => ({
  id: `LP_STAKING:position=${positionId}`,
  type: "LP_STAKING",
  positionId,
});
const deposit = (depositId: string): PortfolioRewardClaimTarget => ({
  id: `LAUNCH_DEPOSIT:project=bubble:deposit=${depositId}`,
  type: "LAUNCH_DEPOSIT",
  projectId: "bubble",
  depositId,
});

const claimTargets: PortfolioRewardClaimTarget[] = [
  lpFee("17"),
  lpFee("42"),
  lpStaking("17"),
  lpStaking("42"),
  { id: "GOV_EMISSION", type: "GOV_EMISSION" },
  { id: `GOV_PROTOCOL:token=${USDC_PATH}`, type: "GOV_PROTOCOL", tokenPath: USDC_PATH },
  deposit("5"),
  deposit("6"),
  deposit("9"),
  { id: "LAUNCH_EMISSION", type: "LAUNCH_EMISSION" },
];
const targetIds = (...targets: PortfolioRewardClaimTarget[]) => targets.map(target => target.id);

const claimable: PortfolioRewardBucketModel = {
  usdValue: "1252.4",
  usdCoverage: "COMPLETE",
  sections: [
    {
      section: "SWAP_FEES",
      usdValue: "152.4",
      usdCoverage: "COMPLETE",
      tokens: [
        {
          tokenPath: USDC_PATH,
          amount: "150000000",
          decimals: 6,
          usdValue: "150",
          usdCoverage: "COMPLETE",
          claimTargetIds: targetIds(lpFee("17"), lpFee("42")),
        },
        {
          tokenPath: WUGNOT_TOKEN.path,
          amount: "2500000",
          decimals: 6,
          usdValue: "2.4",
          usdCoverage: "COMPLETE",
          claimTargetIds: targetIds(lpFee("17")),
        },
      ],
    },
    {
      section: "POSITION_STAKING_REWARDS",
      usdValue: "660",
      usdCoverage: "COMPLETE",
      tokens: [
        {
          tokenPath: GNS_PATH,
          amount: "1320000000",
          decimals: 6,
          usdValue: "660",
          usdCoverage: "COMPLETE",
          claimTargetIds: targetIds(lpStaking("17"), lpStaking("42")),
        },
      ],
    },
    {
      section: "GNS_DELEGATION_REWARDS",
      usdValue: "320",
      usdCoverage: "COMPLETE",
      tokens: [
        {
          tokenPath: GNS_PATH,
          amount: "240000000",
          decimals: 6,
          usdValue: "120",
          usdCoverage: "COMPLETE",
          claimTargetIds: ["GOV_EMISSION"],
        },
        {
          tokenPath: USDC_PATH,
          amount: "200000000",
          decimals: 6,
          usdValue: "200",
          usdCoverage: "COMPLETE",
          claimTargetIds: [`GOV_PROTOCOL:token=${USDC_PATH}`],
        },
      ],
    },
    {
      section: "LAUNCHPAD_REWARDS",
      usdValue: "120",
      usdCoverage: "COMPLETE",
      tokens: [
        {
          tokenPath: BUBBLE_PATH,
          amount: "80000000",
          decimals: 6,
          usdValue: "80",
          usdCoverage: "COMPLETE",
          claimTargetIds: targetIds(deposit("5"), deposit("6"), deposit("9")),
        },
        {
          tokenPath: GNS_PATH,
          amount: "80000000",
          decimals: 6,
          usdValue: "40",
          usdCoverage: "COMPLETE",
          claimTargetIds: ["LAUNCH_EMISSION"],
        },
      ],
    },
  ],
};

const claimed: PortfolioRewardBucketModel = {
  usdValue: "8942",
  usdCoverage: "PARTIAL",
  sections: [
    {
      section: "SWAP_FEES",
      usdValue: "2142",
      usdCoverage: "UNKNOWN",
      tokens: [
        {
          tokenPath: USDC_PATH,
          amount: "2142000000",
          decimals: 6,
          usdValue: "2142",
          usdCoverage: "UNKNOWN",
          claimTargetIds: [],
        },
      ],
    },
    {
      section: "POSITION_STAKING_REWARDS",
      usdValue: "6100",
      usdCoverage: "UNKNOWN",
      tokens: [
        {
          tokenPath: GNS_PATH,
          amount: "12200000000",
          decimals: 6,
          usdValue: "6100",
          usdCoverage: "UNKNOWN",
          claimTargetIds: [],
        },
      ],
    },
    {
      section: "GNS_DELEGATION_REWARDS",
      usdValue: "700",
      usdCoverage: "PARTIAL",
      tokens: [
        {
          tokenPath: GNOMIC_PATH,
          amount: "45000000",
          decimals: 6,
          usdValue: null,
          usdCoverage: "NONE",
          claimTargetIds: [],
        },
        {
          tokenPath: USDC_PATH,
          amount: "700000000",
          decimals: 6,
          usdValue: "700",
          usdCoverage: "COMPLETE",
          claimTargetIds: [],
        },
      ],
    },
    { section: "LAUNCHPAD_REWARDS", usdValue: "0", usdCoverage: "COMPLETE", tokens: [] },
  ],
};

const portfolioRewards: PortfolioRewardsModel = { claimable, claimed, claimTargets };

const emptyBucket: PortfolioRewardBucketModel = {
  usdValue: "0",
  usdCoverage: "COMPLETE",
  sections: (["SWAP_FEES", "POSITION_STAKING_REWARDS", "GNS_DELEGATION_REWARDS", "LAUNCHPAD_REWARDS"] as const).map(
    section => ({ section, usdValue: "0", usdCoverage: "COMPLETE", tokens: [] }),
  ),
};

const balanceDetailInfo: BalanceDetailInfo = {
  availableBalance: "25600",
  stakedBalance: "10400",
  stakedGns: "0",
  unstakedLP: "1300",
  claimableRewards: "1252.4",
  loadingBalance: false,
  loadingPositions: false,
  loadingRewards: false,
  totalClaimedRewards: "8942",
};

const idleClaimControls: PortfolioRewardClaimControls = {
  isClaiming: false,
  isClaimingAll: false,
  claimingKey: null,
  limitExceeded: false,
  limitedKeys: new Set(),
  limitNotice: 0,
  claimAll: fn(),
  claim: fn(),
};

// Preview only: stands in for wallet simulation and signing. Claim All and position #42's
// staking reward exceed the limit; every other claim confirms after a short delay.
const useStoryClaimExecutor = (): PortfolioRewardClaimExecutor => {
  const [isClaiming, setIsClaiming] = useState(false);
  const claim = useCallback(async (targets: PortfolioRewardClaimTarget[]) => {
    setIsClaiming(true);
    await delay(900);
    setIsClaiming(false);
    const exceeds =
      targets.length === claimTargets.length || targets.some(target => target.id === "LP_STAKING:position=42");
    return { status: exceeds ? ("limit" as const) : ("success" as const) };
  }, []);
  return { claim, isClaiming };
};

const ClaimLimitPreview = (props: WalletBalanceDetailProps) => {
  const claimControls = usePortfolioRewardClaimControls("story", useStoryClaimExecutor());
  return (
    <WalletBalanceDetail
      {...props}
      claimControls={claimControls}
      claimAll={() => claimControls.claimAll(claimTargets, claimable.usdValue)}
    />
  );
};

/**
 * The cards only read native token metadata here (wrapped GNOT is shown as GNOT); this local
 * stand-in answers it so the story never calls the RPC node or the API.
 */
const localServices = {
  tokenRepository: {
    getTokenByPath: (path: string) =>
      path === GNOT_TOKEN.path ? Promise.resolve(GNOT_TOKEN) : Promise.reject(new Error(`No local token for ${path}`)),
  },
  positionRepository: { getPositionsByAddress: () => Promise.resolve({ positions: [], totalCount: 0 }) },
  accountRepository: {},
} as unknown as React.ContextType<typeof GnoswapContext>;

const meta = {
  title: "wallet/WalletBalance/WalletBalanceDetail",
  component: WalletBalanceDetail,
  tags: ["autodocs"],
  args: {
    balanceDetailInfo,
    connected: true,
    isSwitchNetwork: false,
    portfolioRewards,
    positionSummary: { stakedUsd: "1.20", unstakedUsd: "1.30", stakedCount: 0, unstakedCount: 1 },
    tokens,
    tokenPrices: {},
    claimAll: fn(),
    claimControls: idleClaimControls,
    breakpoint: DEVICE_TYPE.WEB,
  },
  decorators: [
    function WithWalletServices(Story) {
      const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
      return (
        <QueryClientProvider client={queryClient}>
          <GnoswapContext.Provider value={localServices}>
            <SocialWalletProvider>
              <div style={{ padding: "180px 24px 24px" }}>
                <Story />
              </div>
            </SocialWalletProvider>
          </GnoswapContext.Provider>
        </QueryClientProvider>
      );
    },
  ],
} satisfies Meta<typeof WalletBalanceDetail>;

export default meta;
type Story = StoryObj<typeof WalletBalanceDetail>;

export const Default: Story = {};

/** Claim All exceeds the limit, then rewards are claimed individually from the breakdown. */
export const ClaimLimit: Story = {
  render: args => <ClaimLimitPreview {...args} />,
};

export const NoRewards: Story = {
  args: {
    balanceDetailInfo: { ...balanceDetailInfo, claimableRewards: "0", totalClaimedRewards: "0" },
    portfolioRewards: { claimable: emptyBucket, claimed: emptyBucket, claimTargets: [] },
  },
};

export const RewardsUnavailable: Story = {
  args: {
    balanceDetailInfo: { ...balanceDetailInfo, claimableRewards: "-", totalClaimedRewards: "-" },
    portfolioRewards: null,
  },
};

export const LoadingRewards: Story = {
  args: {
    balanceDetailInfo: { ...balanceDetailInfo, loadingRewards: true },
    portfolioRewards: null,
  },
};
