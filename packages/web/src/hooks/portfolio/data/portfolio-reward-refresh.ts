import {
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
} from "@models/portfolio/portfolio-rewards-model";

const REFRESH_OFFSETS_MS = [2_000, 6_000, 14_000, 30_000, 62_000];

type TargetAmount = { tokenPath: string; amount: string; exclusive?: boolean };

export interface RewardRefreshTarget {
  id: string;
  section: PortfolioRewardSectionType;
  source: "target" | "row";
  amounts: TargetAmount[];
}

export function rewardSectionForTarget(target: PortfolioRewardClaimTarget): PortfolioRewardSectionType {
  switch (target.type) {
    case "LP_FEE": return "SWAP_FEES";
    case "LP_STAKING": return "POSITION_STAKING_REWARDS";
    case "LAUNCH_DEPOSIT": return "LAUNCHPAD_REWARDS";
    default: return "GNS_DELEGATION_REWARDS";
  }
}

// Amounts are unsigned integer strings, so this comparison does not lose precision.
function isLowerAmount(current: string, previous: string): boolean {
  const a = current.replace(/^0+/, "") || "0";
  const b = previous.replace(/^0+/, "") || "0";
  return a.length < b.length || (a.length === b.length && a < b);
}

export function captureRewardRefreshTargets(
  targets: PortfolioRewardClaimTarget[],
  getRewards: (section: PortfolioRewardSectionType) => PortfolioRewardsModel | null | undefined,
): RewardRefreshTarget[] {
  return targets.map(target => {
    const section = rewardSectionForTarget(target);
    const ownAmounts = target.tokenAmounts?.filter(amount => isLowerAmount("0", amount.amount));
    if (ownAmounts?.length) {
      return { id: target.id, section, source: "target", amounts: ownAmounts.map(amount => ({ ...amount })) };
    }
    const rows = getRewards(section)?.claimable.sections.find(item => item.section === section)?.tokens ?? [];
    return {
      id: target.id,
      section,
      source: "row",
      amounts: rows
        .filter(row => row.claimTargetIds.includes(target.id) && isLowerAmount("0", row.amount))
        .map(({ tokenPath, amount, claimTargetIds }) => ({ tokenPath, amount, exclusive: claimTargetIds.length === 1 })),
    };
  });
}

export function rewardTargetDecreased(target: RewardRefreshTarget, data: PortfolioRewardsModel | null | undefined): boolean {
  if (!data) return false;
  const section = data.claimable.sections.find(item => item.section === target.section);
  if (!section) return false;
  const current = data.claimTargets.find(item => item.id === target.id);
  if (!current) return true;
  if (target.source === "target") {
    if (!current.tokenAmounts) return false;
    return target.amounts.some(previous => {
      const amount = current.tokenAmounts?.find(item => item.tokenPath === previous.tokenPath)?.amount ?? "0";
      return isLowerAmount(amount, previous.amount);
    });
  }
  return target.amounts.some(previous => {
    // A shared row can decrease because another target was indexed; it cannot prove this target decreased.
    if (!previous.exclusive) return false;
    const amount = section.tokens.find(item =>
      item.tokenPath === previous.tokenPath && item.claimTargetIds.includes(target.id),
    )?.amount ?? "0";
    return isLowerAmount(amount, previous.amount);
  });
}

export type RewardRefreshPhase = "refreshing" | "done";

export interface RewardRefreshScheduler {
  readonly phase: RewardRefreshPhase;
  readonly remaining: ReadonlySet<string>;
  start: () => void;
  resolve: (id: string) => void;
  cancel: () => void;
}

/** One bounded refresh cycle. Delayed requests are coalesced while a previous one is in flight. */
export function createRewardRefreshScheduler(
  targetIds: Iterable<string>,
  refresh: (remaining: ReadonlySet<string>) => Promise<void>,
  onChange: () => void,
): RewardRefreshScheduler {
  const remaining = new Set(targetIds);
  let phase: RewardRefreshPhase = "refreshing";
  let inFlight = false;
  let queued = false;
  let started = false;
  const timers: number[] = [];

  const clearTimers = () => {
    timers.forEach(timer => window.clearTimeout(timer));
    timers.length = 0;
  };

  const run = () => {
    if (phase !== "refreshing") return;
    if (inFlight) {
      queued = true;
      return;
    }
    inFlight = true;
    void refresh(remaining).catch(error => {
      console.warn("Could not refresh confirmed claim rewards", error);
    }).finally(() => {
      inFlight = false;
      if (phase !== "refreshing") return;
      if (queued) {
        queued = false;
        run();
      }
    });
  };

  return {
    get phase() { return phase; },
    get remaining(): ReadonlySet<string> { return remaining; },
    start() {
      if (started) return;
      started = true;
      for (const offset of REFRESH_OFFSETS_MS) {
        timers.push(window.setTimeout(run, offset));
      }
      onChange();
      run();
    },
    resolve(id: string) {
      if (phase === "done" || !remaining.delete(id)) return;
      if (remaining.size === 0) {
        phase = "done";
        clearTimers();
      }
      onChange();
    },
    cancel() {
      phase = "done";
      remaining.clear();
      clearTimers();
    },
  };
}
