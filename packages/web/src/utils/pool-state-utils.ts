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

export function getReadyPoolState(
  queryClient: QueryClient,
  poolPath: string | null,
  chainId: string,
): ReadyPoolState | null {
  if (!poolPath) return null;

  const pool = queryClient.getQueryState<PoolDetailModel | null>([QUERY_KEY.poolFromDb, encryptId(poolPath)]);
  const liquidity = queryClient.getQueryState<bigint>([QUERY_KEY.poolLiquidity, poolPath, chainId]);
  const sqrtPrice = queryClient.getQueryState<bigint | null>([QUERY_KEY.poolSqrtPriceX96, poolPath, chainId]);

  if (
    !pool ||
    !liquidity ||
    !sqrtPrice ||
    [pool, liquidity, sqrtPrice].some(state => state.status !== "success" || state.isInvalidated) ||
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

export async function refreshReadyPoolState(
  queryClient: QueryClient,
  poolPath: string | null,
  chainId: string,
): Promise<ReadyPoolState | null> {
  if (!poolPath) return null;

  const queryKeys = [
    [QUERY_KEY.poolFromDb, encryptId(poolPath)],
    [QUERY_KEY.poolLiquidity, poolPath, chainId],
    [QUERY_KEY.poolSqrtPriceX96, poolPath, chainId],
  ];
  const cache = queryClient.getQueryCache();
  if (queryKeys.some(queryKey => {
    const query = cache.find(queryKey, { exact: true });
    return !query || query.isDisabled();
  })) return null;

  try {
    await Promise.all(
      queryKeys.map(queryKey =>
        queryClient.refetchQueries({ queryKey, exact: true, type: "all" }, { throwOnError: true, cancelRefetch: true }),
      ),
    );
  } catch {
    return null;
  }

  return getReadyPoolState(queryClient, poolPath, chainId);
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
