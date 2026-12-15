import { useCallback, useEffect, useRef, useState } from "react";

import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";

/** Simulates, signs, and confirms one claim; failures reject after being reported. */
export interface PortfolioRewardClaimExecutor {
  claim: (
    targets: PortfolioRewardClaimTarget[],
    options: { usdValue: string | null; subject?: string; claimAll?: boolean },
  ) => Promise<{ status: "success" | "limit" | "rechecked" }>;
  isClaiming: boolean;
  refreshingTargetIds: ReadonlySet<string>;
}

export interface PortfolioRewardClaimControls {
  /** A claim is being checked, signed, or confirmed; every claim action waits for it. */
  isClaiming: boolean;
  isClaimingAll: boolean;
  /** The section or individual claim in progress. */
  claimingKey: string | null;
  /** Claim All exceeded a transaction limit, so rewards are offered by section. */
  limitExceeded: boolean;
  /** Section or individual claims that exceeded a transaction limit on their own. */
  limitedKeys: ReadonlySet<string>;
  /** Increases when Claim All first exceeds the limit or a user clicks the warning again. */
  limitNotice: number;
  refreshingTargetIds: ReadonlySet<string>;
  claimAll: (targets: PortfolioRewardClaimTarget[], usdValue: string | null) => void;
  claim: (key: string, targets: PortfolioRewardClaimTarget[], usdValue: string | null, subject?: string) => void;
}

interface ClaimLimitState {
  scope: string;
  limitedAllSelection: string | null;
  keys: ReadonlySet<string>;
  notice: number;
}

const CLAIM_ALL_KEY = Symbol("claimAll");
const NO_KEYS: ReadonlySet<string> = new Set();

export const hasUnrefreshedRewardTargets = (
  targets: readonly PortfolioRewardClaimTarget[],
  refreshingTargetIds: ReadonlySet<string>,
): boolean => targets.some(target => refreshingTargetIds.has(target.id));

/**
 * Runs portfolio reward claims one at a time and remembers transaction limits for
 * the wallet `scope`; limits found for another wallet or chain never carry over.
 */
export const usePortfolioRewardClaimControls = (
  scope: string,
  executor: PortfolioRewardClaimExecutor,
  confirmedEmpty = false,
): PortfolioRewardClaimControls => {
  const { claim: executeClaim, isClaiming, refreshingTargetIds } = executor;
  const [claimingKey, setClaimingKey] = useState<string | typeof CLAIM_ALL_KEY | null>(null);
  const [limits, setLimits] = useState<ClaimLimitState>({ scope, limitedAllSelection: null, keys: NO_KEYS, notice: 0 });
  const scopeRef = useRef(scope);
  const generation = useRef(0);
  const inFlight = useRef(false);

  useEffect(() => {
    const scopeChanged = scopeRef.current !== scope;
    scopeRef.current = scope;
    if (!scopeChanged && !confirmedEmpty) return;

    generation.current += 1;
    setLimits(current =>
      current.scope === scope && current.limitedAllSelection === null && current.keys.size === 0
        ? current
        : { scope, limitedAllSelection: null, keys: NO_KEYS, notice: current.notice },
    );
  }, [scope, confirmedEmpty]);

  const run = useCallback(
    (key: string | typeof CLAIM_ALL_KEY, targets: PortfolioRewardClaimTarget[], usdValue: string | null, subject?: string) => {
      if (inFlight.current || targets.length === 0 || hasUnrefreshedRewardTargets(targets, refreshingTargetIds)) return;
      const claimScope = scopeRef.current;
      const selection = key === CLAIM_ALL_KEY ? targets.map(target => target.id).sort().join("\0") : null;
      if (selection !== null && limits.scope === claimScope && selection === limits.limitedAllSelection) {
        setLimits(current => ({ ...current, notice: current.notice + 1 }));
        return;
      }
      inFlight.current = true;
      setClaimingKey(key);
      const claimGeneration = generation.current;
      executeClaim(targets, key === CLAIM_ALL_KEY ? { usdValue, claimAll: true } : subject === undefined ? { usdValue } : { usdValue, subject })
        .then(({ status }) => {
          if (status === "rechecked") return;
          if (scopeRef.current !== claimScope || generation.current !== claimGeneration) return;
          setLimits(current => {
            const state =
              current.scope === claimScope
                ? current
                : { ...current, scope: claimScope, limitedAllSelection: null, keys: NO_KEYS };
            if (key === CLAIM_ALL_KEY) {
              return status === "limit"
                ? { ...state, limitedAllSelection: selection, notice: state.notice + 1 }
                : { ...state, limitedAllSelection: null, keys: NO_KEYS };
            }
            if (status === "limit") return { ...state, keys: new Set(state.keys).add(key) };
            if (!state.keys.has(key)) return state;
            const keys = new Set(state.keys);
            keys.delete(key);
            return { ...state, keys };
          });
        })
        .catch(() => {
          // The executor has already shown the rejection or failure.
        })
        .finally(() => {
          inFlight.current = false;
          setClaimingKey(null);
        });
    },
    [executeClaim, limits.scope, limits.limitedAllSelection, refreshingTargetIds],
  );

  const claimAll = useCallback(
    (targets: PortfolioRewardClaimTarget[], usdValue: string | null) => run(CLAIM_ALL_KEY, targets, usdValue),
    [run],
  );

  const isCurrentScope = limits.scope === scope;
  return {
    isClaiming: isClaiming || claimingKey !== null,
    isClaimingAll: claimingKey === CLAIM_ALL_KEY,
    claimingKey: typeof claimingKey === "string" ? claimingKey : null,
    limitExceeded: isCurrentScope && limits.limitedAllSelection !== null,
    limitedKeys: isCurrentScope ? limits.keys : NO_KEYS,
    limitNotice: limits.notice,
    refreshingTargetIds,
    claimAll,
    claim: run,
  };
};
