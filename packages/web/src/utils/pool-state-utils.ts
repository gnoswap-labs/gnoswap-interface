import type { QueryClient } from "@tanstack/react-query";

import type { PoolDetailModel } from "@models/pool/pool-detail-model";
import { QUERY_KEY } from "@query/query-keys";
import { encryptId } from "@utils/common";

export interface ReadyPoolState {
  poolPath: string;
  price: number;
  currentTick: number;
  liquidity: bigint;
  sqrtPriceX96: bigint;
}

export function getReadyPoolState(queryClient: QueryClient, poolPath: string | null): ReadyPoolState | null {
  if (!poolPath) return null;

  const pool = queryClient.getQueryState<PoolDetailModel | null>([QUERY_KEY.poolFromDb, encryptId(poolPath)]);
  const liquidity = queryClient.getQueryState<bigint>([QUERY_KEY.poolLiquidity, poolPath]);
  const sqrtPrice = queryClient.getQueryState<bigint | null>([QUERY_KEY.poolSqrtPriceX96, poolPath]);

  if (
    !pool ||
    !liquidity ||
    !sqrtPrice ||
    [pool, liquidity, sqrtPrice].some(
      state => state.status !== "success" || state.fetchStatus !== "idle" || state.isInvalidated,
    ) ||
    !pool.data ||
    !Number.isFinite(pool.data.price) ||
    !Number.isFinite(pool.data.currentTick) ||
    liquidity.data === undefined ||
    sqrtPrice.data === null ||
    sqrtPrice.data === undefined ||
    sqrtPrice.data <= 0n
  ) {
    return null;
  }

  return {
    poolPath,
    price: pool.data.price,
    currentTick: pool.data.currentTick,
    liquidity: liquidity.data,
    sqrtPriceX96: sqrtPrice.data,
  };
}

export function isSamePoolState(expected: ReadyPoolState | null, current: ReadyPoolState | null): boolean {
  return (
    expected !== null &&
    current !== null &&
    expected.poolPath === current.poolPath &&
    expected.price === current.price &&
    expected.currentTick === current.currentTick &&
    expected.liquidity === current.liquidity &&
    expected.sqrtPriceX96 === current.sqrtPriceX96
  );
}
