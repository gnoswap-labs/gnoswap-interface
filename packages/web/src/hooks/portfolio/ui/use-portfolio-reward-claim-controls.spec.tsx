import { act, renderHook, waitFor } from "@testing-library/react";

import type { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";

import { usePortfolioRewardClaimControls } from "./use-portfolio-reward-claim-controls";

const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const fee: PortfolioRewardClaimTarget = { id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1" };

const renderControls = (claim: jest.Mock) =>
  renderHook(({ scope }) => usePortfolioRewardClaimControls(scope, { claim, isClaiming: false }), {
    initialProps: { scope: "chain:g1a" },
  });

describe("usePortfolioRewardClaimControls", () => {
  it("switches to individual claims only when Claim All exceeds the limit, and back after a full claim", async () => {
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockResolvedValueOnce({ status: "success" });
    const { result } = renderControls(claim);

    act(() => result.current.claimAll([emission, fee], "10"));
    expect(result.current).toMatchObject({ isClaiming: true, isClaimingAll: true, claimingKey: null });
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(claim).toHaveBeenCalledWith([emission, fee], { usdValue: "10" });
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });

    act(() => result.current.claimAll([emission, fee], null));
    await waitFor(() => expect(result.current.isClaiming).toBe(false));
    expect(result.current).toMatchObject({ limitExceeded: false, limitNotice: 1 });
  });

  it("flags an individual claim that exceeds the limit without leaving individual mode", async () => {
    const claim = jest.fn().mockResolvedValueOnce({ status: "limit" }).mockResolvedValueOnce({ status: "limit" });
    const { result } = renderControls(claim);

    act(() => result.current.claimAll([emission, fee], null));
    await waitFor(() => expect(result.current.limitExceeded).toBe(true));
    act(() => result.current.claim(fee.id, [fee], null));
    expect(result.current.claimingKey).toBe(fee.id);
    await waitFor(() => expect(result.current.isClaiming).toBe(false));

    expect(result.current.limitedKeys.has(fee.id)).toBe(true);
    expect(result.current).toMatchObject({ limitExceeded: true, limitNotice: 1 });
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
