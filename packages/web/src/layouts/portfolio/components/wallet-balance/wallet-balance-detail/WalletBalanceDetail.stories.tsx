import type { Meta, StoryObj } from "@storybook/nextjs";
import { fn } from "@storybook/test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import React, { useCallback, useMemo, useState } from "react";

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
  tokenAmounts: Object.entries(storyTargetAmounts[`LP_FEE:position=${positionId}`]).map(([tokenPath, amount]) => ({ tokenPath, amount })),
});
const lpStaking = (positionId: string): PortfolioRewardClaimTarget => ({
  id: `LP_STAKING:position=${positionId}`,
  type: "LP_STAKING",
  positionId,
  tokenAmounts: Object.entries(storyTargetAmounts[`LP_STAKING:position=${positionId}`]).map(([tokenPath, amount]) => ({ tokenPath, amount })),
});
const deposit = (depositId: string): PortfolioRewardClaimTarget => ({
  id: `LAUNCH_DEPOSIT:project=bubble:deposit=${depositId}`,
  type: "LAUNCH_DEPOSIT",
  projectId: "bubble",
  depositId,
});

// Per-target amounts make partial claims in the simulator update the aggregated rows accurately.
const storyTargetAmounts: Record<string, Record<string, string>> = {
  "LP_FEE:position=17": { [USDC_PATH]: "70000000", [WUGNOT_TOKEN.path]: "2500000" },
  "LP_FEE:position=42": { [USDC_PATH]: "80000000" },
  "LP_STAKING:position=17": { [GNS_PATH]: "600000000", [USDC_PATH]: "50000000" },
  "LP_STAKING:position=42": { [GNS_PATH]: "720000000" },
  GOV_EMISSION: { [GNS_PATH]: "240000000" },
  [`GOV_PROTOCOL:token=${USDC_PATH}`]: { [USDC_PATH]: "200000000" },
  "LAUNCH_DEPOSIT:project=bubble:deposit=5": { [BUBBLE_PATH]: "20000000" },
  "LAUNCH_DEPOSIT:project=bubble:deposit=6": { [BUBBLE_PATH]: "25000000" },
  "LAUNCH_DEPOSIT:project=bubble:deposit=9": { [BUBBLE_PATH]: "35000000" },
  LAUNCH_EMISSION: { [GNS_PATH]: "80000000" },
};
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
  usdValue: "1302.4",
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
      usdValue: "710",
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
        {
          tokenPath: USDC_PATH,
          amount: "50000000",
          decimals: 6,
          usdValue: "50",
          usdCoverage: "COMPLETE",
          claimTargetIds: targetIds(lpStaking("17")),
        },
      ],
    },
    {
      section: "GNS_DELEGATION_REWARDS",
      usdValue: "360",
      usdCoverage: "COMPLETE",
      tokens: [
        {
          tokenPath: GNS_PATH,
          amount: "320000000",
          decimals: 6,
          usdValue: "160",
          usdCoverage: "COMPLETE",
          claimTargetIds: ["GOV_EMISSION", "LAUNCH_EMISSION"],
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
      usdValue: "80",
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
  claimableRewards: "1302.4",
  loadingBalance: false,
  loadingPositions: false,
  loadingRewards: false,
  totalClaimedRewards: "8942",
};

const idleRewardRefresh = {
  refreshingTargetIds: new Set<string>(),
};

const idleClaimControls: PortfolioRewardClaimControls = {
  isClaiming: false,
  isClaimingAll: false,
  claimingKey: null,
  limitExceeded: false,
  limitedKeys: new Set(),
  limitNotice: 0,
  ...idleRewardRefresh,
  claimAll: fn(),
  claim: fn(),
};

// Combined claims exceed the simulated limit; individual targets can still claim separately.
const useStoryClaimExecutor = (
  onSuccess: (targets: PortfolioRewardClaimTarget[]) => void,
): PortfolioRewardClaimExecutor => {
  const [isClaiming, setIsClaiming] = useState(false);
  const claim = useCallback(
    async (targets: PortfolioRewardClaimTarget[]) => {
      setIsClaiming(true);
      await delay(500);
      setIsClaiming(false);
      if (targets.length > 1) return { status: "limit" as const };
      onSuccess(targets);
      return { status: "success" as const };
    },
    [onSuccess],
  );
  return { claim, isClaiming, ...idleRewardRefresh };
};

const ClaimLimitPreview = (props: WalletBalanceDetailProps) => {
  const [remainingTargets, setRemainingTargets] = useState(claimTargets);
  const onSuccess = useCallback((targets: PortfolioRewardClaimTarget[]) => {
    const completed = new Set(targets.map(target => target.id));
    setRemainingTargets(current => current.filter(target => !completed.has(target.id)));
  }, []);
  const executor = useStoryClaimExecutor(onSuccess);
  const claimControls = usePortfolioRewardClaimControls("story", executor, remainingTargets.length === 0);
  const rewards = useMemo(() => {
    const remaining = new Set(remainingTargets.map(target => target.id));
    const claimableSections = claimable.sections.map(section => {
      const tokens = section.tokens.flatMap(token => {
        const ids = token.claimTargetIds.filter(id => remaining.has(id));
        if (ids.length === 0) return [];
        const amount = ids.reduce((sum, id) => sum.plus(storyTargetAmounts[id][token.tokenPath]), BigNumber(0));
        return [
          {
            ...token,
            amount: amount.toFixed(),
            usdValue: BigNumber(token.usdValue ?? "0").multipliedBy(amount).dividedBy(token.amount).toFixed(),
            claimTargetIds: ids,
          },
        ];
      });
      return {
        ...section,
        usdValue: tokens.reduce((sum, token) => sum.plus(token.usdValue), BigNumber(0)).toFixed(),
        tokens,
      };
    });
    const claimedSections = claimed.sections.map((section, index) => {
      const original = claimable.sections[index];
      const remainingSection = claimableSections[index];
      const historyTokens = [...section.tokens];
      original.tokens.forEach(token => {
        const remainingToken = remainingSection.tokens.find(row => row.tokenPath === token.tokenPath);
        const receivedAmount = BigNumber(token.amount).minus(remainingToken?.amount ?? "0");
        if (receivedAmount.isZero()) return;
        const receivedUsd = BigNumber(token.usdValue ?? "0").minus(remainingToken?.usdValue ?? "0");
        const existingIndex = historyTokens.findIndex(history => history.tokenPath === token.tokenPath);
        if (existingIndex === -1) {
          historyTokens.push({
            ...token,
            amount: receivedAmount.toFixed(),
            usdValue: receivedUsd.toFixed(),
            claimTargetIds: [],
          });
          return;
        }
        const existing = historyTokens[existingIndex];
        historyTokens[existingIndex] = {
          ...existing,
          amount: BigNumber(existing.amount).plus(receivedAmount).toFixed(),
          usdValue: BigNumber(existing.usdValue ?? "0").plus(receivedUsd).toFixed(),
          usdCoverage: existing.usdCoverage === "NONE" ? "PARTIAL" : existing.usdCoverage,
        };
      });
      return {
        ...section,
        usdValue: BigNumber(section.usdValue ?? "0")
          .plus(original.usdValue ?? "0")
          .minus(remainingSection.usdValue)
          .toFixed(),
        tokens: historyTokens,
      };
    });
    const claimableTotal = claimableSections.reduce((sum, section) => sum.plus(section.usdValue ?? "0"), BigNumber(0));
    const claimedTotal = claimedSections.reduce((sum, section) => sum.plus(section.usdValue ?? "0"), BigNumber(0));
    return {
      claimTargets: remainingTargets,
      claimable: { ...claimable, usdValue: claimableTotal.toFixed(), sections: claimableSections },
      claimed: { ...claimed, usdValue: claimedTotal.toFixed(), sections: claimedSections },
    };
  }, [remainingTargets]);
  return (
    <WalletBalanceDetail
      {...props}
      balanceDetailInfo={{
        ...props.balanceDetailInfo,
        claimableRewards: rewards.claimable.usdValue,
        totalClaimedRewards: rewards.claimed.usdValue,
      }}
      portfolioRewards={rewards}
      claimControls={claimControls}
      claimAll={() => claimControls.claimAll(rewards.claimTargets, rewards.claimable.usdValue)}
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
  positionRepository: {
    getPositionsByAddress: () => Promise.resolve({ positions: [], totalCount: 0 }),
  },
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

export const RefreshingClaim: Story = {
  args: { claimControls: { ...idleClaimControls, refreshingTargetIds: new Set([claimTargets[0].id]) } },
};

/** Claim All exceeds the limit; section claims run entirely in the local simulator. */
export const ClaimLimit: Story = {
  render: args => <ClaimLimitPreview {...args} />,
};

export const LargeClaimableBalance: Story = {
  args: {
    balanceDetailInfo: {
      ...balanceDetailInfo,
      availableBalance: "2345678.12",
      stakedBalance: "3456789.23",
      totalClaimedRewards: "4567890.34",
      claimableRewards: "2259279.14",
    },
    claimControls: { ...idleClaimControls, limitExceeded: true },
  },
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

export const OneRewardSectionReady: Story = {
  args: {
    balanceDetailInfo: { ...balanceDetailInfo, claimableRewards: "-", totalClaimedRewards: "-" },
    portfolioRewards: {
      claimable: {
        ...portfolioRewards.claimable,
        sections: portfolioRewards.claimable.sections.filter(section => section.section === "SWAP_FEES"),
      },
      claimed: {
        ...portfolioRewards.claimed,
        sections: portfolioRewards.claimed.sections.filter(section => section.section === "SWAP_FEES"),
      },
      claimTargets: portfolioRewards.claimTargets.filter(target => target.type === "LP_FEE"),
    },
  },
};
