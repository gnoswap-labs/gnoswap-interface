import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import {
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
  PortfolioRewardUsdCoverage,
} from "@models/portfolio/portfolio-rewards-model";

import { createDeferred } from "../../test-utils/deferred";
import { QUERY_KEY } from "../query-keys";
import { useGetPortfolioRewards, useGetPositionRewardSections } from "./use-get-portfolio-rewards";

const getRewardsBySection = jest.fn();
const wallet: { account: { address: string } | null; currentChainId: string; availNetwork: boolean } = {
  account: { address: "g1owner" },
  currentChainId: "chain-1",
  availNetwork: true,
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ portfolioRepository: { getRewardsBySection } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));

const sectionNames: PortfolioRewardSectionType[] = [
  "SWAP_FEES", "POSITION_STAKING_REWARDS", "GNS_DELEGATION_REWARDS", "LAUNCHPAD_REWARDS",
];

const rewards = (
  section: PortfolioRewardSectionType,
  usdValue: string | null = "1",
  usdCoverage: PortfolioRewardUsdCoverage = "COMPLETE",
  empty = false,
): PortfolioRewardsModel => {
  const row = {
    tokenPath: `${section}.TOKEN`, amount: "123456789012345678901234567890", decimals: 18,
    usdValue, usdCoverage, claimTargetIds: [],
  };
  const rewardSection = { section, usdValue, usdCoverage, tokens: empty ? [] : [row] };
  return {
    claimable: { usdValue, usdCoverage, sections: [rewardSection] },
    claimed: { usdValue, usdCoverage, sections: [rewardSection] },
    claimTargets: [],
  };
};


const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

describe("independent reward sections", () => {
  beforeEach(() => {
    getRewardsBySection.mockReset();
    wallet.account = { address: "g1owner" };
    wallet.currentChainId = "chain-1";
    wallet.availNetwork = true;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("returns loaded sections incrementally while other sections load or fail", async () => {
    const staking = createDeferred<PortfolioRewardsModel>();
    const launchpad = createDeferred<PortfolioRewardsModel>();
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => {
      if (section === "SWAP_FEES") return Promise.resolve(rewards(section, "3"));
      if (section === "GNS_DELEGATION_REWARDS") return Promise.reject(new Error("governance unavailable"));
      return section === "POSITION_STAKING_REWARDS" ? staking.promise : launchpad.promise;
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });

    await waitFor(() => expect(result.current.sections.GNS_DELEGATION_REWARDS.isError).toBe(true));
    await waitFor(() => expect(result.current.data?.claimable.sections.map(item => item.section)).toEqual(["SWAP_FEES"]));
    expect(result.current.data?.claimable).toMatchObject({ usdValue: "3", usdCoverage: "PARTIAL" });
    expect(result.current).toMatchObject({ isLoading: true, isInitialLoading: true, isError: true, isSuccess: false, complete: false });
    expect(getRewardsBySection).toHaveBeenCalledTimes(4);

    await act(async () => {
      staking.resolve(rewards("POSITION_STAKING_REWARDS", "2"));
      launchpad.resolve(rewards("LAUNCHPAD_REWARDS", "0", "COMPLETE", true));
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.claimable.sections.map(item => item.section)).toEqual([
      "SWAP_FEES", "POSITION_STAKING_REWARDS", "LAUNCHPAD_REWARDS",
    ]);
    expect(result.current.data?.claimable).toMatchObject({ usdValue: "5", usdCoverage: "PARTIAL" });
    expect(result.current.isError).toBe(true);
    expect(result.current.complete).toBe(false);
  });

  it("sums exact decimals and preserves incomplete and historical coverage", async () => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => {
      switch (section) {
        case "SWAP_FEES": return Promise.resolve(rewards(section, "9007199254740993.000000000000000001"));
        case "POSITION_STAKING_REWARDS": return Promise.resolve(rewards(section, "0.000000000000000002", "UNKNOWN"));
        case "GNS_DELEGATION_REWARDS": return Promise.resolve(rewards(section, null, "NONE"));
        case "LAUNCHPAD_REWARDS": return Promise.resolve(rewards(section, "0", "COMPLETE", true));
      }
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.data?.claimable).toMatchObject({
      usdValue: "9007199254740993.000000000000000003", usdCoverage: "PARTIAL",
    });
    expect(result.current.data?.claimable.sections.map(item => item.section)).toEqual(sectionNames);
    expect(result.current.data?.claimed.sections[1]).toMatchObject({ usdCoverage: "UNKNOWN" });
    expect(result.current.isSuccess).toBe(true);
  });

  it.each(["0", "0.00"])("does not count an empty complete section with USD %s as priced", async emptyUsd => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(
      section === "SWAP_FEES" ? rewards(section, null, "NONE") : rewards(section, emptyUsd, "COMPLETE", true),
    ));
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.data?.claimable).toMatchObject({ usdValue: null, usdCoverage: "NONE" });
  });

  it("excludes a failed refresh's stale section and its claim targets", async () => {
    const fee: PortfolioRewardsModel = {
      ...rewards("SWAP_FEES", "7"),
      claimTargets: [{ id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "t", amount: "1" }] }],
    };
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(
      section === "SWAP_FEES" ? fee : rewards(section),
    ));
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.data?.claimTargets).toHaveLength(1);

    const pending = createDeferred<void>();
    getRewardsBySection.mockReturnValue(pending.promise.then(() => { throw new Error("refresh failed"); }));
    let refresh!: Promise<unknown>;
    act(() => { refresh = result.current.sections.SWAP_FEES.refetch(); });
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current.complete).toBe(true);
    expect(result.current.data?.claimTargets).toHaveLength(1);
    await act(async () => {
      pending.resolve();
      await refresh;
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.sections.SWAP_FEES.data).toEqual(fee);
    expect(result.current.data?.claimable.sections.map(item => item.section)).not.toContain("SWAP_FEES");
    expect(result.current.data?.claimTargets).toEqual([]);
    expect(result.current.complete).toBe(false);
    expect(result.current.isSuccess).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it.each(["address", "chain", "network"])("does not expose a previous %s scope", async change => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section)));
    const { wrapper } = setup();
    const { result, rerender } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    await waitFor(() => expect(result.current.complete).toBe(true));
    getRewardsBySection.mockReturnValue(createDeferred<PortfolioRewardsModel>().promise);
    if (change === "address") wallet.account = { address: "g1other" };
    if (change === "chain") wallet.currentChainId = "chain-2";
    if (change === "network") wallet.availNetwork = false;
    rerender();
    expect(result.current.data).toBe(change === "network" ? null : undefined);
    expect(result.current.sections.SWAP_FEES.data).toBeUndefined();
    expect(result.current.complete).toBe(false);
  });

  it("disables requests when no address is available", () => {
    wallet.account = null;
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    expect(result.current).toMatchObject({ data: null, complete: false, isLoading: false, isInitialLoading: false });
    expect(getRewardsBySection).not.toHaveBeenCalled();
  });

  it("invalidates every portfolio domain through the existing prefix", async () => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section, "1")));
    const { wrapper, client } = setup();
    const { result } = renderHook(() => useGetPortfolioRewards({ refetchInterval: false }), { wrapper });
    await waitFor(() => expect(result.current.complete).toBe(true));
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section, "2")));
    await act(async () => { await client.invalidateQueries({ queryKey: [QUERY_KEY.portfolioRewards] }); });
    await waitFor(() => expect(result.current.data?.claimable.usdValue).toBe("8"));
    expect(getRewardsBySection).toHaveBeenCalledTimes(8);
  });

  it("scopes LP queries by address, pool and network and invalidates all pool scopes", async () => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section, "1")));
    const { wrapper, client } = setup();
    const first = renderHook(() => useGetPositionRewardSections({ address: "g1recipient", poolPath: "pool-a" }, { refetchInterval: false }), { wrapper });
    const second = renderHook(() => useGetPositionRewardSections({ address: "g1recipient", poolPath: "pool-b" }, { refetchInterval: false }), { wrapper });
    await waitFor(() => expect(first.result.current.complete && second.result.current.complete).toBe(true));
    expect(getRewardsBySection).toHaveBeenCalledWith("g1recipient", "SWAP_FEES", "pool-a");
    expect(getRewardsBySection).toHaveBeenCalledWith("g1recipient", "POSITION_STAKING_REWARDS", "pool-b");
    expect(getRewardsBySection).toHaveBeenCalledTimes(4);

    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section, "2")));
    await act(async () => { await client.invalidateQueries({ queryKey: [QUERY_KEY.positionRewards, "chain-1", "g1recipient"] }); });
    await waitFor(() => expect(first.result.current.data?.claimable.usdValue).toBe("4"));
    await waitFor(() => expect(second.result.current.data?.claimable.usdValue).toBe("4"));
    expect(getRewardsBySection).toHaveBeenCalledTimes(8);
  });

  it("does not keep another pool's LP claims while the new scope loads", async () => {
    getRewardsBySection.mockImplementation((_address: string, section: PortfolioRewardSectionType) => Promise.resolve(rewards(section)));
    const { wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ poolPath }) => useGetPositionRewardSections({ address: "g1owner", poolPath }, { refetchInterval: false }),
      { wrapper, initialProps: { poolPath: "pool-a" } },
    );
    await waitFor(() => expect(result.current.complete).toBe(true));
    getRewardsBySection.mockReturnValue(createDeferred<PortfolioRewardsModel>().promise);
    rerender({ poolPath: "pool-b" });
    expect(result.current.data).toBeUndefined();
    expect(result.current.isInitialLoading).toBe(true);
  });
});
