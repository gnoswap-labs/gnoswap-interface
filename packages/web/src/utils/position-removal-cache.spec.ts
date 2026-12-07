import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { GetPositionsByAddressResult } from "@repositories/position/response";

import {
  confirmedPositionRemovalsKey,
  ConfirmedPositionRemoval,
  projectConfirmedPositionRemovals,
  reconcileConfirmedPositionRemovals,
} from "./position-removal-cache";

const chain = "dev";
const address = "g1owner";
const poolPath = "token-a:token-b:3000";
const removed = { lpTokenId: "165", poolPath, closed: false, liquidity: 10n } as PositionModel;
const retained = { ...removed, lpTokenId: "164" };
const removal: ConfirmedPositionRemoval = {
  txHash: "remove",
  lpTokenId: removed.lpTokenId,
  poolPath,
  liquidity: "10",
  indexedAt: 100,
};
const removalKey = confirmedPositionRemovalsKey(chain, address);
const openPage = [QUERY_KEY.positions, chain, address, "", 1, 1, false];
const openAll = [QUERY_KEY.positions, chain, address, "", undefined, undefined, false, undefined, undefined, true];
const closedAll = [QUERY_KEY.positions, chain, address, "", undefined, undefined, true, undefined, undefined, true];
const unstakedAll = [...openAll, false];
const stakedAll = [...openAll, true];
const legacyUnfiltered = [QUERY_KEY.positions, chain, address, "", undefined, undefined, false, undefined, false, true];

function observe(client: QueryClient, queryKey: readonly unknown[], rows: PositionModel[], totalCount: number, updatedAt: number) {
  client.setQueryData(queryKey, { positions: rows, totalCount }, { updatedAt });
  const observer = new QueryObserver(client, { queryKey, staleTime: Infinity });
  return observer.subscribe(() => {});
}

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(removalKey, [removal]);
});
afterEach(() => client.clear());

test("an indexed partial-page miss cannot retire the overlay or prove another query caught up", () => {
  const stopPartial = observe(client, openPage, [retained], 2, 110);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(removalKey)).toEqual([removal]);

  const stopComplete = observe(client, openAll, [retained], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  const remaining = client.getQueryData<ConfirmedPositionRemoval[]>(removalKey)!;
  const staleSecondPage = { positions: [removed], totalCount: 2 };
  expect(projectConfirmedPositionRemovals(staleSecondPage, remaining, false)?.positions).toEqual([]);

  stopComplete();
  stopPartial();
});

test("an older closed-inclusive snapshot does not overwrite newer open liquidity", () => {
  const newer = { ...removed, liquidity: 30n };
  const stopOpen = observe(client, openAll, [newer], 1, 130);
  const stopClosed = observe(client, closedAll, [{ ...removed, liquidity: 20n }], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(openAll)).toEqual({ positions: [newer], totalCount: 1 });
  expect(client.getQueryState(openAll)?.dataUpdatedAt).toBe(130);
  expect(client.getQueryData(removalKey)).toEqual([]);
  stopClosed();
  stopOpen();
});

test("complete open absence removes older open rows even when their liquidity differs and preserves closed history", () => {
  const staleOpen = [...openPage.slice(0, 4), 2, 1, false];
  client.setQueryData(closedAll, { positions: [removed], totalCount: 1 }, { updatedAt: 90 });
  client.setQueryData(staleOpen, { positions: [{ ...removed, liquidity: 20n }], totalCount: 2 }, { updatedAt: 90 });
  const stopOpen = observe(client, openAll, [retained], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(staleOpen)).toMatchObject({ positions: [], totalCount: 1 });
  expect(client.getQueryData<GetPositionsByAddressResult>(closedAll)).toMatchObject({
    positions: [{ lpTokenId: "165", closed: true, liquidity: 0n }],
    totalCount: 1,
  });
  expect(client.getQueryData(removalKey)).toEqual([]);
  stopOpen();
});

test.each([false, true])("does not treat absence from staked=%s as proof of removal", staked => {
  const stopFiltered = observe(client, [...openAll, staked], [retained], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(removalKey)).toEqual([removal]);
  stopFiltered();

  const stopUnfiltered = observe(client, legacyUnfiltered, [retained], 1, 130);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(removalKey)).toEqual([]);
  stopUnfiltered();
});

test("removes a newly staked replacement from stale unstaked caches", () => {
  const staked = { ...removed, staked: true, liquidity: 20n };
  client.setQueryData(unstakedAll, { positions: [removed], totalCount: 1 }, { updatedAt: 90 });
  const stopUnfiltered = observe(client, openAll, [staked], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(unstakedAll)).toMatchObject({ positions: [], totalCount: 0 });
  expect(client.getQueryData(removalKey)).toEqual([]);
  stopUnfiltered();
});

test("removes a newly unstaked replacement from stale staked caches", () => {
  const unstaked = { ...removed, staked: false, liquidity: 20n };
  client.setQueryData(stakedAll, { positions: [{ ...removed, staked: true }], totalCount: 1 }, { updatedAt: 90 });
  const stopUnfiltered = observe(client, openAll, [unstaked], 1, 120);
  reconcileConfirmedPositionRemovals(client, chain, address, [removal]);
  expect(client.getQueryData(stakedAll)).toMatchObject({ positions: [], totalCount: 0 });
  expect(client.getQueryData(removalKey)).toEqual([]);
  stopUnfiltered();
});
