export const PORTFOLIO_REWARD_SECTION_TYPES = [
  "SWAP_FEES",
  "POSITION_STAKING_REWARDS",
  "GNS_DELEGATION_REWARDS",
  "LAUNCHPAD_REWARDS",
] as const;

export type PortfolioRewardSectionType = (typeof PORTFOLIO_REWARD_SECTION_TYPES)[number];

/**
 * - `COMPLETE`: every amount is valued; an empty group is a real `"0"`.
 * - `PARTIAL`: `usdValue` sums only the valued amounts.
 * - `NONE`: no amount is valued and `usdValue` is `null`.
 * - `UNKNOWN`: claimed rewards whose recorded USD has no recorded price coverage.
 */
export const PORTFOLIO_REWARD_USD_COVERAGES = ["COMPLETE", "PARTIAL", "NONE", "UNKNOWN"] as const;

export type PortfolioRewardUsdCoverage = (typeof PORTFOLIO_REWARD_USD_COVERAGES)[number];

export const PORTFOLIO_REWARD_CLAIM_TARGET_TYPES = [
  "LP_FEE",
  "LP_STAKING",
  "GOV_PROTOCOL",
  "GOV_EMISSION",
  "LAUNCH_PROTOCOL",
  "LAUNCH_EMISSION",
  "LAUNCH_DEPOSIT",
] as const;

export type PortfolioRewardClaimTargetType = (typeof PORTFOLIO_REWARD_CLAIM_TARGET_TYPES)[number];

/** One contract claim scope. Several token rows may reference the same target. */
type PortfolioRewardClaimTargetFields = {
  id: string;
  positionId?: string;
  depositId?: string;
  projectId?: string;
  tokenPath?: string;
};

type PortfolioRewardTargetAmount = { tokenPath: string; amount: string };

export type PortfolioRewardClaimTarget = PortfolioRewardClaimTargetFields & (
  | { type: "LP_FEE" | "LP_STAKING"; positionId: string; tokenAmounts: PortfolioRewardTargetAmount[] }
  | { type: Exclude<PortfolioRewardClaimTargetType, "LP_FEE" | "LP_STAKING">; tokenAmounts?: PortfolioRewardTargetAmount[] }
);

export interface PortfolioRewardTokenModel {
  tokenPath: string;
  /** Raw integer amount in the token's smallest unit. */
  amount: string;
  decimals: number;
  usdValue: string | null;
  usdCoverage: PortfolioRewardUsdCoverage;
  /** Claimable rows only; claimed rows have none. */
  claimTargetIds: string[];
}

export interface PortfolioRewardSectionModel {
  section: PortfolioRewardSectionType;
  usdValue: string | null;
  usdCoverage: PortfolioRewardUsdCoverage;
  tokens: PortfolioRewardTokenModel[];
}

export interface PortfolioRewardBucketModel {
  usdValue: string | null;
  usdCoverage: PortfolioRewardUsdCoverage;
  /** Loaded sections in `PORTFOLIO_REWARD_SECTION_TYPES` order; partial results omit unavailable sections. */
  sections: PortfolioRewardSectionModel[];
}

export interface PortfolioRewardsModel {
  claimable: PortfolioRewardBucketModel;
  claimed: PortfolioRewardBucketModel;
  claimTargets: PortfolioRewardClaimTarget[];
}
