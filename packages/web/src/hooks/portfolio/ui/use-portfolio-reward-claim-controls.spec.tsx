import { act, renderHook, waitFor } from "@testing-library/react";

import type { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";

import { createDeferred } from "../../../test-utils/deferred";
import { usePortfolioRewardClaimControls } from "./use-portfolio-reward-claim-controls";

const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const fee: PortfolioRewardClaimTarget = { id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };

const idleRefresh = { refreshingTargetIds: new Set<string>() };

const renderControls = (claim: jest.Mock) =>
  renderHook(({ scope }) => usePortfolioRewardClaimControls(scope, { claim, isClaiming: false, ...idleRefresh }), {
    initialProps: { scope: "chain:g1a" },
  });

describe("usePortfolioRewardClaimControls", () => {
  it("leaves normal Claim All success out of fallback mode", async () => {
    const claim = jest.fn().mockResolvedValue({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claimAll([emission, fee], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 0 });
    expect(result.current.limitedKeys.size).toBe(0);
  });

  it("rejects only selections containing a refreshing target", async () => {
    const claim = jest.fn().mockResolvedValue({ status: "success" });
    const { result, rerender } = renderHook(
      ({ refreshingTargetIds }) => usePortfolioRewardClaimControls("chain:g1a", {
        claim, isClaiming: false, refreshingTargetIds,
      }),
      { initialProps: { refreshingTargetIds: new Set([fee.id]) } },
    );

    act(() => result.current.claimAll([fee, emission], null));
    act(() => result.current.claim(fee.id, [fee], null));
    expect(claim).not.toHaveBeenCalled();
    act(() => result.current.claim(emission.id, [emission], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledWith([emission], { usdValue: null });

    rerender({ refreshingTargetIds: new Set() });
    act(() => result.current.claim(fee.id, [fee], null));
    expect(claim).toHaveBeenCalledWith([fee], { usdValue: null });
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
  });

  it("switches to section claims only when Claim All exceeds the limit, and back after a full claim", async () => {
    const claim = jest
      .fn()
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "rechecked" })
      .mockResolvedValueOnce({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claimAll([emission, fee], "10"));
    expect(result.current).toMatchObject({ isClaiming: true, isClaimingAll: true, claimingKey: null });
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledWith([emission, fee], { usdValue: "10", claimAll: true });
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });

    act(() => result.current.claimAll([emission], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledWith([emission], { usdValue: "10", claimAll: true });
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });

    act(() => result.current.claimAll([fee], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("rechecks limited selections on manual clicks and clears limits after success", async () => {
    const claim = jest
      .fn()
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "success" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "success" })
      .mockResolvedValueOnce({ status: "limit" });
    const { result } = renderControls(claim);
    const finish = () => waitFor(() => expect(result.current.isClaiming).toBe(false));

    act(() => result.current.claimAll([emission, fee], null));
    await finish();
    act(() => result.current.claim(fee.id, [fee], null, "Swap fees"));
    await finish();
    expect(claim).toHaveBeenCalledWith([fee], { usdValue: null, subject: "Swap fees" });
    act(() => result.current.claim(emission.id, [emission], null));
    await finish();
    expect(result.current.limitedKeys).toEqual(new Set([fee.id, emission.id]));

    act(() => result.current.claim(fee.id, [fee], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });
    expect(result.current.limitedKeys).toEqual(new Set([emission.id]));

    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 2 });
    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 3 });
    expect(claim).toHaveBeenCalledTimes(6);
    act(() => result.current.claimAll([fee], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 3 });
    expect(result.current.limitedKeys.size).toBe(0);
    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 4 });
  });

  it("requires another click after a limited selection is rechecked", async () => {
    const claim = jest.fn()
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "rechecked" })
      .mockResolvedValueOnce({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claimAll([emission, fee], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    act(() => result.current.claimAll([emission, fee], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledTimes(2);
    expect(result.current.limitExceeded).toBe(true);

    act(() => result.current.claimAll([emission, fee], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledTimes(3);
    expect(result.current.limitExceeded).toBe(false);
  });

  it("runs one claim at a time and recovers after a rejected claim", async () => {
    const pending = createDeferred<void>();
    const rejection = pending.promise.then(() => { throw new Error("rejected in wallet"); });
    const claim = jest.fn().mockReturnValueOnce(rejection).mockResolvedValueOnce({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claim(fee.id, [fee], null));
    act(() => result.current.claimAll([emission], null));
    expect(claim).toHaveBeenCalledTimes(1);

    await act(async () => pending.resolve());
    expect(result.current).toMatchObject({ isClaiming: false, limitExceeded: false, limitNotice: 0 });
    expect(result.current.limitedKeys.size).toBe(0);

    act(() => result.current.claimAll([emission], null));
    expect(claim).toHaveBeenCalledTimes(2);
  });

  it("resets only for confirmed empty rewards and ignores an older in-flight result", async () => {
    const pending = createDeferred<{ status: "limit" }>();
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(
      ({ confirmedEmpty }) =>
        usePortfolioRewardClaimControls("chain:g1a", { claim, isClaiming: false, ...idleRefresh }, confirmedEmpty),
      { initialProps: { confirmedEmpty: false } },
    );

    act(() => result.current.claimAll([emission, fee], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    rerender({ confirmedEmpty: false });
    expect(result.current.limitExceeded).toBe(true);

    act(() => result.current.claimAll([emission], null));
    rerender({ confirmedEmpty: true });
    expect(result.current.limitExceeded).toBe(false);
    await act(async () => pending.resolve({ status: "limit" }));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("does not restore a wallet's old limits or a pending result after switching away and back", async () => {
    const pending = createDeferred<{ status: "limit" }>();
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderControls(claim);

    act(() => result.current.claimAll([emission], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    act(() => result.current.claimAll([fee], null));
    rerender({ scope: "chain:g1b" });
    rerender({ scope: "chain:g1a" });
    await act(async () => pending.resolve({ status: "limit" }));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("never carries a limit into another wallet or chain", async () => {
    const pending = createDeferred<{ status: "limit" }>();
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderControls(claim);

    act(() => result.current.claimAll([emission], null));
    await waitFor(() => expect(result.current.limitExceeded).toBe(true));
    rerender({ scope: "chain:g1b" });
    expect(result.current.limitExceeded).toBe(false);

    act(() => result.current.claimAll([emission], null));
    rerender({ scope: "chain:g1c" });
    await act(async () => pending.resolve({ status: "limit" }));
    expect(result.current).toMatchObject({ isClaiming: false, limitExceeded: false, limitNotice: 1 });
  });
});
