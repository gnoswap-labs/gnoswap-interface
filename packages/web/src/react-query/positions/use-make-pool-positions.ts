import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { PoolModel } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { PositionMapper } from "@models/position/mapper/position-mapper";
import { isGNOTPath } from "@utils/common";
import { QUERY_KEY } from "../query-keys";

export const makeDisplayPoolPosition = (position: PositionModel, pool: PoolModel) =>
  PositionMapper.makePoolPosition(position, {
    ...pool,
    tokenA: isGNOTPath(pool.tokenA.path) ? GNOT_TOKEN : pool.tokenA,
    tokenB: isGNOTPath(pool.tokenB.path) ? GNOT_TOKEN : pool.tokenB,
  });

const MAX_CONCURRENT_POOL_DETAILS = 8;
const POOL_DETAIL_TIMEOUT = 15_000;
const REFETCH_INTERVAL = 5_000;
let activePoolDetails = 0;
const waitingPoolDetails: Array<() => void> = [];

const fetchPoolDetail = async (
  fetch: () => Promise<PoolModel>,
  signal: AbortSignal | undefined,
): Promise<PoolModel> => {
  if (activePoolDetails < MAX_CONCURRENT_POOL_DETAILS) {
    activePoolDetails++;
  } else {
    await new Promise<void>((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener("abort", cancel);
        resolve();
      };
      const cancel = () => {
        const index = waitingPoolDetails.indexOf(start);
        if (index !== -1) waitingPoolDetails.splice(index, 1);
        reject(new Error("Pool detail request cancelled"));
      };
      if (signal?.aborted) {
        cancel();
      } else {
        waitingPoolDetails.push(start);
        signal?.addEventListener("abort", cancel, { once: true });
      }
    });
  }

  try {
    if (signal?.aborted) throw new Error("Pool detail request cancelled");
    return await fetch();
  } finally {
    const next = waitingPoolDetails.shift();
    if (next) next();
    else activePoolDetails--;
  }
};

export const useMakePoolPositions = (positions: PositionModel[] | undefined, isPositionDataAvailable: boolean) => {
  const { poolRepository } = useGnoswapContext();
  const poolPaths = useMemo(
    () => (isPositionDataAvailable ? [...new Set(positions?.map(position => position.poolPath) ?? [])] : []),
    [isPositionDataAvailable, positions],
  );
  const queries = useQueries({
    queries: poolPaths.map(path => ({
      queryKey: [QUERY_KEY.poolDetail, path],
      queryFn: ({ signal }: { signal?: AbortSignal }) =>
        fetchPoolDetail(
          () => poolRepository.getPoolDetailByPoolPath(path, { signal, timeout: POOL_DETAIL_TIMEOUT }),
          signal,
        ),
      retry: false,
      refetchOnMount: true,
      refetchOnReconnect: true,
      refetchInterval: REFETCH_INTERVAL,
    })),
  });
  const poolDataRef = useRef<Array<PoolModel | undefined>>([]);
  if (
    poolDataRef.current.length !== queries.length ||
    queries.some((query, index) => query.data !== poolDataRef.current[index])
  ) {
    poolDataRef.current = queries.map(query => query.data);
  }
  const pools = poolDataRef.current;
  const isFetched = isPositionDataAvailable && pools.every(pool => pool !== undefined);
  const isError = queries.some(query => query.isError);
  const isLoading = queries.some(query => query.isLoading);

  const data = useMemo(() => {
    if (!isFetched) return [];

    const poolsByPath = new Map(pools.map(pool => [pool!.poolPath, pool!]));
    return (positions ?? []).map(position => {
      const pool = poolsByPath.get(position.poolPath)!;
      return makeDisplayPoolPosition(position, pool);
    });
  }, [isFetched, positions, pools]);

  const refetch = useCallback(async () => {
    await Promise.all(queries.map(query => query.refetch()));
  }, [queries]);

  return { data, isFetched, isLoading, isError, refetch };
};
