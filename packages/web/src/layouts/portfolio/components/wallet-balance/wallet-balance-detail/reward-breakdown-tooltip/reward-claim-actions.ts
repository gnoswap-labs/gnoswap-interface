import {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardClaimTargetType,
  PortfolioRewardSectionType,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";

// One row can aggregate many positions or deposits whose claims also collect other
// tokens, so these are offered per target instead of as one row-wide claim.
const CLAIMS_PER_TARGET: Record<PortfolioRewardClaimTargetType, boolean> = {
  LP_FEE: true,
  LP_STAKING: true,
  LAUNCH_DEPOSIT: true,
  GOV_PROTOCOL: false,
  GOV_EMISSION: false,
  LAUNCH_PROTOCOL: false,
  LAUNCH_EMISSION: false,
};

/** Whether claiming the target can collect other tokens, so it is chosen per position or deposit. */
export const isPerTargetClaim = (target: PortfolioRewardClaimTarget): boolean => CLAIMS_PER_TARGET[target.type];

export interface RewardClaimAction {
  /** Identifies the claim scope; equal scopes share the same in-flight and limit state. */
  key: string;
  targets: PortfolioRewardClaimTarget[];
  /** Other reward tokens the same contract calls collect. */
  relatedTokenPaths: string[];
  /** Known USD of everything the action claims, or null when it cannot be attributed. */
  usdValue: string | null;
}

export type RewardRowClaim =
  | { kind: "direct"; action: RewardClaimAction }
  | { kind: "perTarget"; actions: RewardClaimAction[] };

export const getRewardClaimKey = (targets: PortfolioRewardClaimTarget[]): string =>
  targets
    .map(target => target.id)
    .sort()
    .join(" ");

export const getRewardRowKey = (section: PortfolioRewardSectionType, tokenPath: string): string =>
  `${section}:${tokenPath}`;

/** Individual claims for every claimable row, keyed by `getRewardRowKey`. */
export const buildRewardRowClaims = (
  bucket: PortfolioRewardBucketModel,
  claimTargets: PortfolioRewardClaimTarget[],
): Map<string, RewardRowClaim> => {
  const targetById = new Map(claimTargets.map(target => [target.id, target]));
  const tokenPathsByTarget = new Map<string, Set<string>>();
  for (const section of bucket.sections) {
    for (const token of section.tokens) {
      for (const id of token.claimTargetIds) {
        const tokenPaths = tokenPathsByTarget.get(id) ?? new Set<string>();
        tokenPaths.add(token.tokenPath);
        tokenPathsByTarget.set(id, tokenPaths);
      }
    }
  }

  const makeAction = (token: PortfolioRewardTokenModel, targets: PortfolioRewardClaimTarget[]): RewardClaimAction => {
    const related = new Set<string>();
    for (const target of targets) {
      tokenPathsByTarget.get(target.id)?.forEach(tokenPath => {
        if (tokenPath !== token.tokenPath) related.add(tokenPath);
      });
    }
    const claimsExactlyRow = targets.length === token.claimTargetIds.length && related.size === 0;
    return {
      key: getRewardClaimKey(targets),
      targets,
      relatedTokenPaths: Array.from(related),
      usdValue: claimsExactlyRow && token.usdCoverage === "COMPLETE" ? token.usdValue : null,
    };
  };

  const claims = new Map<string, RewardRowClaim>();
  for (const section of bucket.sections) {
    for (const token of section.tokens) {
      const targets = token.claimTargetIds.flatMap(id => targetById.get(id) ?? []);
      if (targets.length === 0) continue;
      claims.set(
        getRewardRowKey(section.section, token.tokenPath),
        targets.length > 1 && targets.some(isPerTargetClaim)
          ? { kind: "perTarget", actions: targets.map(target => makeAction(token, [target])) }
          : { kind: "direct", action: makeAction(token, targets) },
      );
    }
  }
  return claims;
};
