import { css } from "@emotion/react";
import type { Meta, StoryObj } from "@storybook/nextjs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createInstance } from "i18next";
import React, { useMemo, useState } from "react";
import { I18nextProvider } from "react-i18next";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { initialPool } from "@models/pool/pool-model";
import type {
  PortfolioRewardSectionModel,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";
import type { PoolPositionModel } from "@models/position/pool-position-model";
import type { TokenModel } from "@models/token/token-model";
import type { TokenPriceModel } from "@models/token/token-price-model";
import { GnoswapContext } from "@providers/gnoswap-service-provider/GnoswapServiceProvider";
import { DEVICE_TYPE } from "@styles/media";

import koBusiness from "../../../../../../../public/locales/ko/business.json";
import koPool from "../../../../../../../public/locales/ko/Pool.json";
import enBusiness from "../../../../../../../public/locales/en/business.json";
import enPool from "../../../../../../../public/locales/en/Pool.json";
import MyLiquidityContent from "./MyLiquidityContent";

const storyToken = (path: string, symbol: string, decimals: number): TokenModel => ({
  type: "GRC20",
  chainId: "gnoland1",
  createdAt: "",
  name: symbol,
  path,
  decimals,
  symbol,
  displaySymbol: symbol,
  logoURI: "",
  priceID: path,
});

const gns = storyToken("gno.land/r/gnoswap/gns", "GNS", 6);
const usdc = storyToken("gno.land/r/gnoswap/test_token/usdc", "USDC", 6);
const bubble = storyToken("gno.land/r/gnoswap/test_token/bubble", "BUBBLE", 18);

const tokenPrices = {
  [gns.priceID]: { usd: "0.42" },
  [usdc.priceID]: { usd: "1" },
  [bubble.priceID]: { usd: "0.05" },
} as Record<string, TokenPriceModel>;

const position: PoolPositionModel = {
  id: 1,
  lpTokenId: "1",
  poolPath: `${gns.path}:${usdc.path}:3000`,
  owner: "g1storyowner",
  staked: true,
  tickLower: -60,
  tickUpper: 60,
  liquidity: BigInt(1),
  tokenABalance: "1250.5",
  tokenBBalance: "310.25",
  positionUsdValue: "835.46",
  unclaimedFeeAAmount: "0",
  unclaimedFeeBAmount: "0",
  apr: "0",
  stakedAt: "",
  rewards: [
    {
      rewardToken: { ...usdc, rewardType: "SWAP_FEE" },
      totalAmount: "12340000",
      claimableAmount: "12340000",
      claimableUsd: "12.34",
      apr: null,
    },
    {
      rewardToken: { ...gns, rewardType: "INTERNAL_REWARD" },
      totalAmount: "30500000",
      claimableAmount: "30500000",
      claimableUsd: "12.81",
      apr: null,
    },
  ],
  claimedRewards: [],
  totalClaimedUsd: "0",
  closed: false,
  usdValue: 835.46,
  tokenUri: "",
  totalDailyRewardsUsd: "0",
  stakedUsdValue: "0",
  feeTier: "FEE_3000",
  pool: {
    ...initialPool,
    tokenA: gns,
    tokenB: usdc,
    rewardTokens: [
      { ...gns, rewardType: "INTERNAL_REWARD" },
      { ...bubble, rewardType: "EXTERNAL_REWARD" },
    ],
  },
};

const reward = (token: TokenModel, amount: string, usdValue: string): PortfolioRewardTokenModel => ({
  tokenPath: token.path,
  amount,
  decimals: token.decimals,
  usdValue,
  usdCoverage: "UNKNOWN",
  claimTargetIds: [],
});

const section = (
  type: PortfolioRewardSectionType,
  usdValue: string,
  tokens: PortfolioRewardTokenModel[],
): PortfolioRewardSectionModel => ({
  section: type,
  usdValue,
  usdCoverage: tokens.length === 0 ? "COMPLETE" : "UNKNOWN",
  tokens,
});

/** The merged result of the section queries: only the sections that loaded are present. */
const claimedRewards = (...sections: PortfolioRewardSectionModel[]): PortfolioRewardsModel => ({
  claimable: { usdValue: "0", usdCoverage: "COMPLETE", sections: [] },
  claimed: { usdValue: "0", usdCoverage: "UNKNOWN", sections },
  claimTargets: [],
});

const swapFees = section("SWAP_FEES", "128.45", [reward(gns, "58400000", "24.2"), reward(usdc, "104250000", "104.25")]);
const stakingRewards = section("POSITION_STAKING_REWARDS", "73.2", [
  reward(gns, "120500000", "50.61"),
  reward(bubble, "518000000000000000000", "22.59"),
]);

/** The header only reads native token metadata here; this stand-in keeps the story off the network. */
const localServices = {
  tokenRepository: {
    getTokenByPath: (path: string) =>
      path === GNOT_TOKEN.path ? Promise.resolve(GNOT_TOKEN) : Promise.reject(new Error(`No local token for ${path}`)),
  },
} as unknown as React.ContextType<typeof GnoswapContext>;

const meta = {
  title: "pool/MyLiquidityContent",
  component: MyLiquidityContent,
  tags: ["autodocs"],
  args: {
    connected: true,
    positions: [position],
    breakpoint: DEVICE_TYPE.WEB,
    isDisabledButton: false,
    claimAll: () => undefined,
    loadingTransactionClaim: false,
    isOtherPosition: false,
    isLoadingPositionsById: false,
    tokenPrices,
    isSwitchNetwork: false,
    tokens: [gns, usdc, bubble],
    positionRewards: claimedRewards(swapFees, stakingRewards),
    isLoadingPositionRewards: false,
  },
  decorators: [
    function WithPoolServices(Story, context) {
      const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
      const locale = context.globals.locale || "en";
      const i18n = useMemo(() => {
        const instance = createInstance();
        instance.init({
          lng: locale,
          fallbackLng: "en",
          interpolation: { escapeValue: false },
          resources: {
            en: { Pool: enPool, business: enBusiness },
            ko: { Pool: koPool, business: koBusiness },
          },
        });
        return instance;
      }, [locale]);

      return (
        <QueryClientProvider client={queryClient}>
          <GnoswapContext.Provider value={localServices}>
            <I18nextProvider i18n={i18n}>
              <Story />
            </I18nextProvider>
          </GnoswapContext.Provider>
        </QueryClientProvider>
      );
    },
    (Story: React.ComponentType) => (
      <div css={wrapper}>
        <div css={contentWrap}>
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof MyLiquidityContent>;

export default meta;
type Story = StoryObj<typeof MyLiquidityContent>;

export const Default: Story = {};

/** A successful history with nothing claimed yet is a real zero. */
export const NothingClaimed: Story = {
  args: {
    positionRewards: claimedRewards(section("SWAP_FEES", "0", []), section("POSITION_STAKING_REWARDS", "0", [])),
  },
};

/** One section failed: it stays unavailable and the other is never presented as the total. */
export const OneSectionUnavailable: Story = {
  args: { positionRewards: claimedRewards(swapFees) },
};

export const ClaimedRewardsUnavailable: Story = {
  args: { positionRewards: null },
};

export const LoadingClaimedRewards: Story = {
  args: { positionRewards: null, isLoadingPositionRewards: true },
};

const wrapper = () => css`
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  margin-top: 50px;
`;

const contentWrap = () => css`
  width: 1000px;
`;
