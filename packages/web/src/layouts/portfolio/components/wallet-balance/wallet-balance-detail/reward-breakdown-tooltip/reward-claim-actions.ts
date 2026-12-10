import BigNumber from "bignumber.js";

import {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionType,
} from "@models/portfolio/portfolio-rewards-model";

export interface RewardClaimAction {
  /** Identifies the claim scope; equal scopes share the same in-flight and limit state. */
  key: string;
  targets: PortfolioRewardClaimTarget[];
  /** Known USD of everything the action claims, or null when it cannot be attributed. */
  usdValue: string | null;
}

export interface RewardSectionClaim {
  /** Claims everything claimable in the section in one transaction. */
  action: RewardClaimAction;
  /** The same targets one by one, for a section whose own claim exceeded the transaction limit. */
  targetActions: RewardClaimAction[];
}

export const getRewardClaimKey = (targets: PortfolioRewardClaimTarget[]): string =>
  targets
    .map(target => target.id)
    .sort()
    .join(" ");

/**
 * One claim per section that holds claimable rewards, keyed by section. A target shared by
 * several token rows is claimed once, and a section only ever claims its own rows' targets.
 */
export const buildRewardSectionClaims = (
  bucket: PortfolioRewardBucketModel,
  claimTargets: PortfolioRewardClaimTarget[],
): Map<PortfolioRewardSectionType, RewardSectionClaim> => {
  const targetById = new Map(claimTargets.map(target => [target.id, target]));
  const claims = new Map<PortfolioRewardSectionType, RewardSectionClaim>();

  for (const section of bucket.sections) {
    const targets = new Map<string, PortfolioRewardClaimTarget>();
    // The section USD describes the claim only when the claim collects every reward in it.
    let claimsEveryReward = true;
    for (const token of section.tokens) {
      if (!BigNumber(token.amount).isGreaterThan(0)) continue;
      const rowTargets = token.claimTargetIds.flatMap(id => targetById.get(id) ?? []);
      if (rowTargets.length === 0 || rowTargets.length !== token.claimTargetIds.length) claimsEveryReward = false;
      for (const target of rowTargets) targets.set(target.id, target);
    }
    if (targets.size === 0) continue;

    const sectionTargets = Array.from(targets.values());
    claims.set(section.section, {
      action: {
        key: getRewardClaimKey(sectionTargets),
        targets: sectionTargets,
        usdValue: claimsEveryReward && section.usdCoverage === "COMPLETE" ? section.usdValue : null,
      },
      // Token rows add up many targets, so one target's share of a row's USD is unknown.
      targetActions: sectionTargets.map(target => ({
        key: getRewardClaimKey([target]),
        targets: [target],
        usdValue: null,
      })),
    });
  }
  return claims;
};
