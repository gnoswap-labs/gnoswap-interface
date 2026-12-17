import {
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
} from "@models/portfolio/portfolio-rewards-model";
import { createDeferred } from "../../../test-utils/deferred";

import { captureRewardRefreshTargets, createRewardRefreshScheduler, rewardTargetDecreased } from "./portfolio-reward-refresh";

const fee: PortfolioRewardClaimTarget = {
  id: "fee", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "9007199254740993" }],
};
const governance: PortfolioRewardClaimTarget = { id: "governance", type: "GOV_EMISSION" };

function rewards(
  section: PortfolioRewardSectionType,
  targets: PortfolioRewardClaimTarget[],
  rows: { tokenPath: string; amount: string; claimTargetIds: string[] }[],
  usdValue = "1",
): PortfolioRewardsModel {
  const tokens = rows.map(row => ({ ...row, decimals: 6, usdValue, usdCoverage: "COMPLETE" as const }));
  const bucket = { usdValue, usdCoverage: "COMPLETE" as const, sections: [{ section, usdValue, usdCoverage: "COMPLETE" as const, tokens }] };
  return { claimable: bucket, claimed: bucket, claimTargets: targets };
}

afterEach(() => jest.useRealTimers());

it("compares each selected target's raw amounts exactly instead of its USD value or another target", () => {
  const baseline = rewards("SWAP_FEES", [fee], [{ tokenPath: "ugnot", amount: "9007199254740993", claimTargetIds: [fee.id] }]);
  const [snapshot] = captureRewardRefreshTargets([fee], () => baseline);
  const same = rewards("SWAP_FEES", [fee], baseline.claimable.sections[0].tokens, "500");
  expect(rewardTargetDecreased(snapshot, same)).toBe(false);
  const increased = { ...fee, tokenAmounts: [{ tokenPath: "ugnot", amount: "9007199254740994" }] };
  expect(rewardTargetDecreased(snapshot, rewards("SWAP_FEES", [increased], []))).toBe(false);
  const decreased = { ...fee, tokenAmounts: [{ tokenPath: "ugnot", amount: "9007199254740992" }] };
  expect(rewardTargetDecreased(snapshot, rewards("SWAP_FEES", [decreased], []))).toBe(true);
  expect(rewardTargetDecreased(snapshot, rewards("SWAP_FEES", [], []))).toBe(true);
  expect(rewardTargetDecreased(snapshot, null)).toBe(false);
  expect(rewardTargetDecreased(snapshot, rewards("GNS_DELEGATION_REWARDS", [], []))).toBe(false);
});

it("uses the selected governance target's cached raw rows when it has no tokenAmounts", () => {
  const other: PortfolioRewardClaimTarget = { id: "other", type: "GOV_PROTOCOL", tokenPath: "token" };
  const rows = [
    { tokenPath: "token", amount: "000100", claimTargetIds: [governance.id] },
    { tokenPath: "unrelated", amount: "20", claimTargetIds: [other.id] },
  ];
  const baseline = rewards("GNS_DELEGATION_REWARDS", [governance, other], rows);
  const [snapshot] = captureRewardRefreshTargets([governance], () => baseline);
  expect(snapshot.amounts).toEqual([{ tokenPath: "token", amount: "000100" }]);
  expect(rewardTargetDecreased(snapshot, rewards("GNS_DELEGATION_REWARDS", [governance, other], [
    rows[0], { ...rows[1], amount: "1" },
  ]))).toBe(false);
  expect(rewardTargetDecreased(snapshot, rewards("GNS_DELEGATION_REWARDS", [governance, other], [
    { ...rows[0], amount: "99" }, rows[1],
  ]))).toBe(true);
  expect(rewardTargetDecreased(snapshot, rewards("GNS_DELEGATION_REWARDS", [other], [rows[1]]))).toBe(true);
  const [withoutBaseline] = captureRewardRefreshTargets([governance], () => undefined);
  expect(rewardTargetDecreased(withoutBaseline, rewards("GNS_DELEGATION_REWARDS", [], []))).toBe(true);
  expect(rewardTargetDecreased(withoutBaseline, rewards("GNS_DELEGATION_REWARDS", [governance], []))).toBe(false);
  const shared = { ...rows[0], claimTargetIds: [governance.id, other.id] };
  const before = rewards("GNS_DELEGATION_REWARDS", [governance, other], [shared]);
  const after = rewards("GNS_DELEGATION_REWARDS", [governance, other], [{ ...shared, amount: "1" }]);
  for (const claimed of captureRewardRefreshTargets([governance, other], () => before)) {
    expect(rewardTargetDecreased(claimed, before)).toBe(false);
    expect(rewardTargetDecreased(claimed, after)).toBe(true);
  }
  const [sharedSnapshot] = captureRewardRefreshTargets([governance], () =>
    rewards("GNS_DELEGATION_REWARDS", [governance, other], [shared]),
  );
  expect(rewardTargetDecreased(sharedSnapshot, after)).toBe(true);
  expect(rewardTargetDecreased(sharedSnapshot, rewards("GNS_DELEGATION_REWARDS", [other], [
    { ...shared, claimTargetIds: [other.id] },
  ]))).toBe(true);
});

it("refreshes immediately and at exponential offsets, then waits for regular query updates", async () => {
  jest.useFakeTimers();
  const started = Date.now();
  const calls: { offset: number; ids: string[] }[] = [];
  const scheduler = createRewardRefreshScheduler(["fee", "governance"], async ids => {
    calls.push({ offset: Date.now() - started, ids: [...ids] });
  }, jest.fn());
  scheduler.start();
  await jest.advanceTimersByTimeAsync(2_000);
  scheduler.resolve("fee");
  await jest.advanceTimersByTimeAsync(60_000);
  expect(calls).toEqual([
    { offset: 0, ids: ["fee", "governance"] },
    { offset: 2_000, ids: ["fee", "governance"] },
    { offset: 6_000, ids: ["governance"] },
    { offset: 14_000, ids: ["governance"] },
    { offset: 30_000, ids: ["governance"] },
    { offset: 62_000, ids: ["governance"] },
  ]);
  await jest.advanceTimersByTimeAsync(120_000);
  expect(calls).toHaveLength(6);
  expect(scheduler.phase).toBe("refreshing");
  scheduler.resolve("governance");
  expect(scheduler.phase).toBe("done");
});

it("bounds the lock for successful flat or increased shared rewards without unlocking immediately", async () => {
  jest.useFakeTimers();
  const protocol: PortfolioRewardClaimTarget = { id: "protocol", type: "GOV_PROTOCOL", tokenPath: "token" };
  const row = { tokenPath: "token", amount: "100", claimTargetIds: [governance.id, protocol.id] };
  const targets = [governance, protocol];
  const snapshots = captureRewardRefreshTargets(targets, () => rewards("GNS_DELEGATION_REWARDS", targets, [row]));
  const scheduler = createRewardRefreshScheduler(targets.map(target => target.id), async () => {}, jest.fn());
  scheduler.start();
  const flat = rewards("GNS_DELEGATION_REWARDS", targets, [row]);
  for (const snapshot of snapshots) {
    expect(rewardTargetDecreased(snapshot, flat)).toBe(false);
    scheduler.observe(snapshot.id);
  }
  await jest.advanceTimersByTimeAsync(61_999);
  expect([...scheduler.remaining]).toEqual([governance.id, protocol.id]);
  const increased = rewards("GNS_DELEGATION_REWARDS", targets, [{ ...row, amount: "110" }]);
  expect(snapshots.every(snapshot => !rewardTargetDecreased(snapshot, increased))).toBe(true);
  await jest.advanceTimersByTimeAsync(1);
  expect(scheduler.phase).toBe("done");
  expect([...scheduler.remaining]).toEqual([]);
});

it("keeps unobserved targets locked after the fallback delay until a successful update", async () => {
  jest.useFakeTimers();
  const changed = jest.fn();
  const scheduler = createRewardRefreshScheduler(["fee", "governance"], async () => {}, changed);
  scheduler.start();
  scheduler.observe("fee");
  await jest.advanceTimersByTimeAsync(62_000);
  expect([...scheduler.remaining]).toEqual(["governance"]);
  scheduler.observe("unrelated");
  expect([...scheduler.remaining]).toEqual(["governance"]);
  scheduler.observe("governance");
  expect(scheduler.phase).toBe("done");
  expect([...scheduler.remaining]).toEqual([]);
});

it("coalesces elapsed offsets and cancels outstanding work when resolved or cancelled", async () => {
  jest.useFakeTimers();
  const first = createDeferred<void>();
  const refresh = jest.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
  const scheduler = createRewardRefreshScheduler(["fee"], refresh, jest.fn());
  scheduler.start();
  await jest.advanceTimersByTimeAsync(62_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  first.resolve();
  await jest.advanceTimersByTimeAsync(0);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(scheduler.phase).toBe("refreshing");

  const another = createRewardRefreshScheduler(["fee"], refresh, jest.fn());
  another.start();
  another.resolve("fee");
  const pending = createDeferred<void>();
  refresh.mockReturnValueOnce(pending.promise);
  const cancelled = createRewardRefreshScheduler(["fee"], refresh, jest.fn());
  cancelled.start();
  await jest.advanceTimersByTimeAsync(2_000);
  cancelled.cancel();
  pending.resolve();
  await jest.advanceTimersByTimeAsync(120_000);
  expect(refresh).toHaveBeenCalledTimes(4);
  expect(another.phase).toBe("done");
  expect(cancelled.phase).toBe("done");
});
