import { QueryClient } from "@tanstack/react-query";

import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { GetPositionsByAddressResult } from "@repositories/position/response";

type PositionSnapshot = GetPositionsByAddressResult & {
  completePositions?: readonly PositionModel[];
  removalEvidence?: readonly PositionModel[];
};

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

const asClosed = (position: PositionModel): PositionModel => ({
  ...position,
  closed: true,
  liquidity: 0n,
  tokenABalance: "0",
  tokenBBalance: "0",
  positionUsdValue: "0",
  usdValue: 0,
});

const reflectsRemoval = (position: PositionModel, removal: ConfirmedPositionRemoval) =>
  position.closed || (position.liquidity > 0n && position.liquidity.toString() !== removal.liquidity);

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
  data: PositionSnapshot | undefined,
  removals: readonly ConfirmedPositionRemoval[],
  withClosed: boolean | undefined,
): GetPositionsByAddressResult | undefined {
  if (!data || removals.length === 0) return data;

  let changed = false;
  const positions = data.positions.flatMap(position => {
    if (withClosed && position.closed) return [position];
    if (!removals.some(removal => samePosition(position, removal))) return [position];
    changed = true;
    return withClosed ? [asClosed(position)] : [];
  });
  let removed = 0;
  if (!withClosed) {
    for (const position of data.completePositions ?? data.positions) {
      if (removals.some(removal => samePosition(position, removal))) removed += 1;
    }
  }
  if (!changed && !removed) return data;
  return { positions: changed ? positions : data.positions, totalCount: Math.max(0, data.totalCount - removed) };
}

export function reconcileConfirmedPositionRemovals(
  client: QueryClient,
  chainId: string | null | undefined,
  address: string,
  removals: readonly ConfirmedPositionRemoval[],
) {
  const queries = client.getQueryCache().findAll({
    queryKey: [QUERY_KEY.positions, chainId, address],
    predicate: query => query.queryKey[3] !== "staked-infinite",
  });
  const reconciled = removals.flatMap(removal => {
    if (removal.indexedAt === null) return [];
    const indexedAt = removal.indexedAt;
    let evidence: { at: number; position?: PositionModel } | undefined;
    for (const query of queries) {
      const [, , , path, page, , , withAvailableStake, stakedOnly, fetchAll, staked] = query.queryKey;
      if (!query.isActive() || (path && path !== removal.poolPath)) continue;
      const snapshot = query.state.data as PositionSnapshot | undefined;
      const at = query.state.dataUpdatedAt;
      if (!snapshot || at < indexedAt) return [];
      const rows = snapshot.completePositions ?? snapshot.positions;
      const position = rows.find(row => samePosition(row, removal));
      const complete = rows.length === snapshot.totalCount &&
        (snapshot.completePositions !== undefined || fetchAll === true || page === undefined || page === 1);
      if (position ? !reflectsRemoval(position, removal) : !complete) return [];
      // A filtered list can catch up without proving what happened to the position.
      const current = position ?? snapshot.removalEvidence?.find(row => samePosition(row, removal));
      if (!position && (stakedOnly === true || withAvailableStake === true || staked !== undefined)) {
        if (!current || !reflectsRemoval(current, removal)) continue;
      }
      if (!evidence || at > evidence.at || (at === evidence.at && current && !evidence.position)) {
        evidence = { at, position: current };
      }
    }
    return evidence ? [{ removal, indexedAt, current: evidence.position }] : [];
  });
  if (!reconciled.length) return;

  // Other pages may still have the pre-removal response cached. Reconcile those
  // before removing the overlay so an inactive page cannot resurrect the position.
  for (const query of queries) {
    const { queryKey: key, state: { data, dataUpdatedAt } } = query;
    const snapshot = data as PositionSnapshot | undefined;
    if (!snapshot) continue;
    function patchRows(rows: readonly PositionModel[]) {
      let changed = false;
      let removed = 0;
      const positions = rows.flatMap(position => {
        const match = reconciled.find(({ removal }) => samePosition(position, removal));
        if (!match) return [position];
        // Different liquidity only proves a later change if the snapshot is new enough.
        if (dataUpdatedAt >= match.indexedAt && reflectsRemoval(position, match.removal)) return [position];
        changed = true;
        const replacement = match.current ?? asClosed(position);
        if (
          (replacement.closed && key[6] !== true) ||
          (key[8] === true && !replacement.staked) ||
          (key[10] !== undefined && replacement.staked !== key[10])
        ) {
          removed += 1;
          return [];
        }
        return [replacement];
      });
      return { positions, changed, removed };
    }
    const window = patchRows(snapshot.positions);
    const complete = snapshot.completePositions && patchRows(snapshot.completePositions);
    if (!window.changed && !complete?.changed) continue;
    client.setQueryData<PositionSnapshot>(key, {
      positions: window.positions,
      totalCount: Math.max(0, snapshot.totalCount - (complete?.removed ?? window.removed)),
      completePositions: complete?.positions,
    }, { updatedAt: dataUpdatedAt });
  }

  client.setQueryData<ConfirmedPositionRemoval[]>(confirmedPositionRemovalsKey(chainId, address), previous =>
    previous?.filter(removal => !reconciled.some(item => item.removal === removal)),
  );
}
