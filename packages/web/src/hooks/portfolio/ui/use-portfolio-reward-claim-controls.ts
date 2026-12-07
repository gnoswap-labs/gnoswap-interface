import { useCallback, useEffect, useRef, useState } from "react";

import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";

/** Simulates, signs, and confirms one claim; failures reject after being reported. */
export interface PortfolioRewardClaimExecutor {
  claim: (
    targets: PortfolioRewardClaimTarget[],
    options: { usdValue: string | null },
  ) => Promise<{ status: "success" | "limit" }>;
  isClaiming: boolean;
}

export interface PortfolioRewardClaimControls {
  /** A claim is being checked, signed, or confirmed; every claim action waits for it. */
  isClaiming: boolean;
  isClaimingAll: boolean;
  /** The individual claim in progress. */
  claimingKey: string | null;
  /** Claim All exceeded a transaction limit, so rewards are offered individually. */
  limitExceeded: boolean;
  /** Individual claims that exceeded a transaction limit on their own. */
  limitedKeys: ReadonlySet<string>;
  /** Increases each time Claim All exceeds the limit, so the individual claims can be shown. */
  limitNotice: number;
  claimAll: (targets: PortfolioRewardClaimTarget[], usdValue: string | null) => void;
  claim: (key: string, targets: PortfolioRewardClaimTarget[], usdValue: string | null) => void;
}

interface ClaimLimitState {
  scope: string;
  exceeded: boolean;
  keys: ReadonlySet<string>;
  notice: number;
}

const CLAIM_ALL_KEY = Symbol("claimAll");
const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * Runs portfolio reward claims one at a time and remembers transaction limits for
 * the wallet `scope`; limits found for another wallet or chain never carry over.
 */
export const usePortfolioRewardClaimControls = (
  scope: string,
  executor: PortfolioRewardClaimExecutor,
): PortfolioRewardClaimControls => {
  const { claim: executeClaim, isClaiming } = executor;
  const [claimingKey, setClaimingKey] = useState<string | typeof CLAIM_ALL_KEY | null>(null);
  const [limits, setLimits] = useState<ClaimLimitState>({ scope, exceeded: false, keys: NO_KEYS, notice: 0 });
  const scopeRef = useRef(scope);
  const inFlight = useRef(false);

  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);

  const run = useCallback(
    (key: string | typeof CLAIM_ALL_KEY, targets: PortfolioRewardClaimTarget[], usdValue: string | null) => {
      if (inFlight.current || targets.length === 0) return;
      inFlight.current = true;
      setClaimingKey(key);
      const claimScope = scopeRef.current;
      executeClaim(targets, { usdValue })
        .then(({ status }) => {
          if (scopeRef.current !== claimScope) return;
          setLimits(current => {
            const state =
              current.scope === claimScope
                ? current
                : { ...current, scope: claimScope, exceeded: false, keys: NO_KEYS };
            if (key === CLAIM_ALL_KEY) {
              return status === "limit"
                ? { ...state, exceeded: true, notice: state.notice + 1 }
                : { ...state, exceeded: false, keys: NO_KEYS };
            }
            return status === "limit" ? { ...state, keys: new Set(state.keys).add(key) } : state;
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
    [executeClaim],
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
    limitExceeded: isCurrentScope && limits.exceeded,
    limitedKeys: isCurrentScope ? limits.keys : NO_KEYS,
    limitNotice: limits.notice,
    claimAll,
    claim: run,
  };
};
