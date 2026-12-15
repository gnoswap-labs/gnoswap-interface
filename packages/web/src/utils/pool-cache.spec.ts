import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { QUERY_KEY } from "@query/query-keys";
import { createPoolMutationRefresh } from "./pool-cache";

const pool = "gno.land/r/demo/a:gno.land/r/demo/b:3000";
const other = "gno.land/r/demo/a:gno.land/r/demo/b:500";
const chain = "chain-1";
const address = "g1owner";

describe("pool mutation refresh", () => {
  let client: QueryClient;
  let updateBalances: jest.Mock;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, cacheTime: Infinity } } });
    updateBalances = jest.fn().mockResolvedValue(undefined);
  });
  afterEach(() => client.clear());

  it("refreshes RPC liquidity at confirmation and indexed projections only at the watermark", async () => {
    const rpcKeys = [
      [QUERY_KEY.rpcPools, [other, pool]],
      [QUERY_KEY.poolLiquidity, pool],
      [QUERY_KEY.poolTicks, pool, false, -100, 100],
    ];
    const indexedKeys = [
      [QUERY_KEY.poolFromDb, pool],
      [QUERY_KEY.poolDetail, chain, encodeURIComponent(pool)],
      [QUERY_KEY.poolLiquidityTicks, pool, "segments"],
      [QUERY_KEY.pools],
      [QUERY_KEY.positions, chain, address, pool, 2, 20, true],
      [QUERY_KEY.positions, chain, address, "", 1, 10, false],
      [QUERY_KEY.positionSummary, chain, address, pool],
      [QUERY_KEY.positionRewards, chain, address, "position", "12"],
      [QUERY_KEY.portfolioRewards, chain, address, "SWAP_FEES", "", true],
      [QUERY_KEY.portfolioRewards, chain, address, "POSITION_STAKING_REWARDS", "", true],
    ];
    const untouchedKeys = [
      [QUERY_KEY.poolLiquidity, other],
      [QUERY_KEY.poolFromDb, other],
      [QUERY_KEY.poolDetail, "other-chain", pool],
      [QUERY_KEY.poolLiquidityTicks, other],
      [QUERY_KEY.poolSqrtPriceX96, pool],
      [QUERY_KEY.prices, pool, "1D"],
      [QUERY_KEY.positions, chain, "g1other", pool],
      [QUERY_KEY.positionRewards, "other-chain", address, pool],
      [QUERY_KEY.portfolioRewards, chain, address, "GNS_DELEGATION_REWARDS", "", true],
      [QUERY_KEY.portfolioRewards, chain, "g1other", "SWAP_FEES", "", true],
    ];
    const calls = new Map<string, jest.Mock>();
    const unsubscribers = [...rpcKeys, ...indexedKeys, ...untouchedKeys].map(key => {
      const fetch = jest.fn().mockResolvedValue("updated");
      calls.set(JSON.stringify(key), fetch);
      client.setQueryData(key, "before");
      return new QueryObserver(client, { queryKey: key, queryFn: fetch, staleTime: Infinity }).subscribe(() => {});
    });
    const refresh = createPoolMutationRefresh(client, {
      poolPaths: [pool, pool],
      chainId: chain,
      address,
      updateBalances,
    });

    await refresh.onUpdate("SUCCESS");
    rpcKeys.forEach(key => {
      expect(client.getQueryData(key)).toBe("updated");
      expect(calls.get(JSON.stringify(key))).toHaveBeenCalledTimes(1);
    });
    indexedKeys.forEach(key => expect(client.getQueryData(key)).toBe("before"));
    expect(updateBalances).toHaveBeenCalledTimes(1);

    await refresh.onEmit("SUCCESS");
    indexedKeys.forEach(key => {
      expect(client.getQueryData(key)).toBe("updated");
      expect(calls.get(JSON.stringify(key))).toHaveBeenCalledTimes(1);
    });
    rpcKeys.forEach(key => expect(calls.get(JSON.stringify(key))).toHaveBeenCalledTimes(1));
    untouchedKeys.forEach(key => {
      expect(client.getQueryData(key)).toBe("before");
      expect(calls.get(JSON.stringify(key))).not.toHaveBeenCalled();
    });
    unsubscribers.forEach(unsubscribe => unsubscribe());
  });

  it("refreshes price queries for creation or swaps but not for failed transactions", async () => {
    const keys = [
      [QUERY_KEY.poolSqrtPriceX96, pool],
      [QUERY_KEY.prices, pool, "7D"],
      [QUERY_KEY.poolSqrtPriceX96, other],
      [QUERY_KEY.positions, chain, address, pool],
    ];
    keys.forEach(key => client.setQueryData(key, "before"));
    const refresh = createPoolMutationRefresh(client, {
      poolPaths: [pool], chainId: chain, address, priceChanged: true, updateBalances,
    });
    await refresh.onUpdate("FAILED");
    await refresh.onEmit("FAILED");
    keys.forEach(key => expect(client.getQueryState(key)?.isInvalidated).toBe(false));
    expect(updateBalances).not.toHaveBeenCalled();

    await refresh.onUpdate("SUCCESS");
    expect(client.getQueryState(keys[0])?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys[1])?.isInvalidated).toBe(false);
    await refresh.onEmit("SUCCESS");
    expect(client.getQueryState(keys[1])?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys[2])?.isInvalidated).toBe(false);
    expect(client.getQueryState(keys[3])?.isInvalidated).toBe(true);
  });
});
