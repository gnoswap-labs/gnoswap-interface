import { QueryClient } from "@tanstack/react-query";

import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { GetPositionsByAddressResult } from "@repositories/position/response";

export interface ConfirmedPositionRemoval {
  txHash: string;
  lpTokenId: string;
  poolPath: string;
  liquidity: string;
  indexedAt: number | null;
}

export const confirmedPositionRemovalsKey = (chainId: string | null | undefined, address: string) =>
  [QUERY_KEY.confirmedPositionRemovals, chainId, address] as const;

const samePosition = (position: PositionModel, removal: ConfirmedPositionRemoval) =>
  position.lpTokenId === removal.lpTokenId && position.poolPath === removal.poolPath;

export function recordConfirmedPositionRemovals(
  client: QueryClient,
  chainId: string | null | undefined,
  address: string,
  txHash: string,
  positions: readonly PositionModel[],
) {
  if (!chainId || positions.length === 0) return;
  client.setQueryData<ConfirmedPositionRemoval[]>(confirmedPositionRemovalsKey(chainId, address), previous => {
    const removals = previous ?? [];
    const additions = positions
      .filter(position => !removals.some(removal => removal.txHash === txHash && samePosition(position, removal)))
      .map(position => ({
        txHash,
        lpTokenId: position.lpTokenId,
        poolPath: position.poolPath,
        liquidity: position.liquidity.toString(),
        indexedAt: null,
      }));
    return additions.length ? [...removals, ...additions] : removals;
  });
}

export function markPositionRemovalsIndexed(
  client: QueryClient,
  chainId: string | null | undefined,
  address: string,
  txHash: string,
) {
  if (!chainId) return;
  client.setQueryData<ConfirmedPositionRemoval[]>(confirmedPositionRemovalsKey(chainId, address), previous =>
    previous?.map(removal => removal.txHash === txHash ? { ...removal, indexedAt: Date.now() } : removal),
  );
}

export function projectConfirmedPositionRemovals(
  data: GetPositionsByAddressResult | undefined,
  removals: readonly ConfirmedPositionRemoval[],
  withClosed: boolean | undefined,
): GetPositionsByAddressResult | undefined {
  if (!data || removals.length === 0) return data;

  let changed = 0;
  const positions = data.positions.flatMap(position => {
    if (!removals.some(removal => samePosition(position, removal))) return [position];
    changed += 1;
    if (!withClosed) return [];
    return [{
      ...position,
      closed: true,
      liquidity: 0n,
      tokenABalance: "0",
      tokenBBalance: "0",
      positionUsdValue: "0",
      usdValue: 0,
    }];
  });
  if (!changed) return data;
  return { positions, totalCount: withClosed ? data.totalCount : Math.max(0, data.totalCount - changed) };
}

export function reconcileConfirmedPositionRemovals(
  client: QueryClient,
  chainId: string | null | undefined,
  address: string,
  removals: readonly ConfirmedPositionRemoval[],
  data: GetPositionsByAddressResult,
  dataUpdatedAt: number,
  options: { withClosed?: boolean; fetchAll?: boolean; poolPath: string; stakedOnly?: boolean; withAvailableStake?: boolean },
) {
  const queries = client.getQueryCache().findAll({ queryKey: [QUERY_KEY.positions, chainId, address] });
  const reconciled: { removal: ConfirmedPositionRemoval; current: PositionModel | undefined }[] = removals.flatMap(removal => {
    const indexedAt = removal.indexedAt;
    if (indexedAt === null || dataUpdatedAt < indexedAt) return [];
    if (options.poolPath && options.poolPath !== removal.poolPath) return [];
    const current = data.positions.find(position => samePosition(position, removal));
    const changedPosition = current && (current.closed ||
      (current.liquidity > 0n && current.liquidity.toString() !== removal.liquidity));
    const completeAbsence = !current && !options.stakedOnly && !options.withAvailableStake &&
      (!options.withClosed || options.fetchAll);
    if (!changedPosition && !completeAbsence) return [];

    const relevant = queries.filter(query => {
      const path = query.queryKey[3];
      return query.isActive() && (!path || path === removal.poolPath);
    });
    const caughtUp = relevant.every(query => {
      const snapshot = query.state.data as GetPositionsByAddressResult | undefined;
      if (!snapshot || !Array.isArray(snapshot.positions) || query.state.dataUpdatedAt < indexedAt) return false;
      const position = snapshot.positions.find(item => samePosition(item, removal));
      return !position || position.closed || (position.liquidity > 0n && position.liquidity.toString() !== removal.liquidity);
    });
    if (!caughtUp) return [];

    const latest = current ?? relevant.flatMap(query => {
      const snapshot = query.state.data as GetPositionsByAddressResult;
      return snapshot.positions.filter(position => samePosition(position, removal));
    })[0];
    return [{ removal, current: latest }];
  });
  if (!reconciled.length) return;

  // Other pages may still have the pre-removal response cached. Reconcile those
  // before removing the overlay so an inactive page cannot resurrect the position.
  for (const [key] of client.getQueriesData<GetPositionsByAddressResult>([QUERY_KEY.positions, chainId, address])) {
    client.setQueryData<GetPositionsByAddressResult>(key, previous => {
      if (!previous || !Array.isArray(previous.positions)) return previous;
      let removed = 0;
      let changed = false;
      const positions = previous.positions.flatMap(position => {
        const match = reconciled.find(({ removal }) => samePosition(position, removal));
        if (!match) return [position];
        changed = true;
        if (!match.current || (match.current.closed && key[6] !== true) || (key[8] === true && !match.current.staked)) {
          removed += 1;
          return [];
        }
        return [match.current];
      });
      return changed ? { positions, totalCount: Math.max(0, previous.totalCount - removed) } : previous;
    });
  }

  client.setQueryData<ConfirmedPositionRemoval[]>(confirmedPositionRemovalsKey(chainId, address), previous =>
    previous?.filter(removal => !reconciled.some(item => item.removal === removal)),
  );
}
