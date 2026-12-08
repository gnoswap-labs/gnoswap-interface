import { act, renderHook, waitFor } from "@testing-library/react";

import type { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";

import { usePortfolioRewardClaimControls } from "./use-portfolio-reward-claim-controls";

const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const fee: PortfolioRewardClaimTarget = { id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };

const renderControls = (claim: jest.Mock) =>
  renderHook(({ scope }) => usePortfolioRewardClaimControls(scope, { claim, isClaiming: false }), {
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
    expect(claim).toHaveBeenCalledWith([emission, fee], { usdValue: "10" });
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });

    act(() => result.current.claimAll([emission, fee], "10"));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });

    act(() => result.current.claimAll([emission, fee], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("retains fallback after a section succeeds and opens it only once per episode", async () => {
    const claim = jest
      .fn()
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "success" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "success" })
      .mockResolvedValueOnce({ status: "limit" });
    const { result } = renderControls(claim);
    const finish = () => waitFor(() => expect(result.current.isClaiming).toBe(false));

    act(() => result.current.claimAll([emission, fee], null));
    await finish();
    act(() => result.current.claim(fee.id, [fee], null));
    await finish();
    act(() => result.current.claim(emission.id, [emission], null));
    await finish();
    expect(result.current.limitedKeys).toEqual(new Set([fee.id, emission.id]));

    act(() => result.current.claim(fee.id, [fee], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });
    expect(result.current.limitedKeys).toEqual(new Set([emission.id]));

    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });
    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
    expect(result.current.limitedKeys.size).toBe(0);
    act(() => result.current.claimAll([emission], null));
    await finish();
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 2 });
  });

  it("runs one claim at a time and recovers after a rejected claim", async () => {
    const pending = Promise.withResolvers<{ status: "success" }>();
    const claim = jest.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claim(fee.id, [fee], null));
    act(() => result.current.claimAll([emission], null));
    expect(claim).toHaveBeenCalledTimes(1);

    await act(async () => pending.reject(new Error("rejected in wallet")));
    expect(result.current).toMatchObject({ isClaiming: false, limitExceeded: false, limitNotice: 0 });
    expect(result.current.limitedKeys.size).toBe(0);

    act(() => result.current.claimAll([emission], null));
    expect(claim).toHaveBeenCalledTimes(2);
  });

  it("resets only for confirmed empty rewards and ignores an older in-flight result", async () => {
    const pending = Promise.withResolvers<{ status: "limit" }>();
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(
      ({ confirmedEmpty }) =>
        usePortfolioRewardClaimControls("chain:g1a", { claim, isClaiming: false }, confirmedEmpty),
      { initialProps: { confirmedEmpty: false } },
    );

    act(() => result.current.claimAll([emission, fee], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    rerender({ confirmedEmpty: false });
    expect(result.current.limitExceeded).toBe(true);

    act(() => result.current.claimAll([emission, fee], null));
    rerender({ confirmedEmpty: true });
    expect(result.current.limitExceeded).toBe(false);
    await act(async () => pending.resolve({ status: "limit" }));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("does not restore a wallet's old limits or a pending result after switching away and back", async () => {
    const pending = Promise.withResolvers<{ status: "limit" }>();
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderControls(claim);

    act(() => result.current.claimAll([emission], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    act(() => result.current.claimAll([emission], null));
    rerender({ scope: "chain:g1b" });
    rerender({ scope: "chain:g1a" });
    await act(async () => pending.resolve({ status: "limit" }));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("never carries a limit into another wallet or chain", async () => {
    const pending = Promise.withResolvers<{ status: "limit" }>();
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
