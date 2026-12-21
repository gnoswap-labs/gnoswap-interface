import { type Query, type UseQueryOptions, useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolModel } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { PositionMapper } from "@models/position/mapper/position-mapper";
import { isGNOTPath } from "@utils/common";
import { isMissingPoolDetail, poolDetailQueryKey, poolDetailRequestOptions } from "@query/pools/pool-detail-request";

export const makeDisplayPoolPosition = (position: PositionModel, pool: PoolModel) =>
  PositionMapper.makePoolPosition(position, {
    ...pool,
    tokenA: isGNOTPath(pool.tokenA.path) ? GNOT_TOKEN : pool.tokenA,
    tokenB: isGNOTPath(pool.tokenB.path) ? GNOT_TOKEN : pool.tokenB,
  });

const MAX_CONCURRENT_POOL_DETAILS = 8;
const REFETCH_INTERVAL = 60_000;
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

export const useMakePoolPositions = (
  positions: PositionModel[] | undefined,
  isPositionDataAvailable: boolean,
  retryMissing = false,
  allowPartial = false,
) => {
  const { poolRepository } = useGnoswapContext();
  const { currentChainId } = useWallet();
  const queryClient = useQueryClient();
  const nextPoolPaths = useMemo(
    () => (isPositionDataAvailable ? [...new Set(positions?.map(position => position.poolPath) ?? [])] : []),
    [isPositionDataAvailable, positions],
  );
  const poolPathsRef = useRef<string[]>([]);
  if (
    poolPathsRef.current.length !== nextPoolPaths.length ||
    nextPoolPaths.some((path, index) => path !== poolPathsRef.current[index])
  ) {
    poolPathsRef.current = nextPoolPaths;
  }
  const poolPaths = poolPathsRef.current;
  const queries = useQueries<UseQueryOptions<PoolModel, Error>[]>({
    queries: poolPaths.map(path => {
      const queryKey = poolDetailQueryKey(currentChainId, path);
      const state = queryClient.getQueryState(queryKey);
      return {
        queryKey,
        enabled: retryMissing || state?.data !== undefined || !isMissingPoolDetail(state?.error),
        queryFn: ({ signal }: { signal?: AbortSignal }) =>
          fetchPoolDetail(
            () => poolRepository.getPoolDetailByPoolPath(path, poolDetailRequestOptions(signal)),
            signal,
          ),
        retry: false,
        refetchOnMount: (query: Query<PoolModel, Error>) => !isMissingPoolDetail(query.state.error),
        refetchOnReconnect: (query: Query<PoolModel, Error>) => !isMissingPoolDetail(query.state.error),
        refetchOnWindowFocus: (query: Query<PoolModel, Error>) => !isMissingPoolDetail(query.state.error),
        refetchInterval: (_data: PoolModel | undefined, query: Query<PoolModel, Error>) =>
          isMissingPoolDetail(query.state.error) ? false : REFETCH_INTERVAL,
      };
    }),
  });
  const poolDataRef = useRef<Array<PoolModel | undefined>>([]);
  if (
    poolDataRef.current.length !== queries.length ||
    queries.some((query, index) => query.data !== poolDataRef.current[index])
  ) {
    poolDataRef.current = queries.map(query => query.data);
  }
  const pools = poolDataRef.current;
  const isFetched = isPositionDataAvailable && queries.every(query =>
    query.data !== undefined || (isMissingPoolDetail(query.error) && (!retryMissing || !query.isFetching)),
  );
  const isError = queries.some(query => query.isError && (query.data !== undefined || !isMissingPoolDetail(query.error)));
  const isMissing = queries.some(query => query.data === undefined && isMissingPoolDetail(query.error));
  const isLoading = queries.some(query => query.isLoading);
  const queriesRef = useRef(queries);
  queriesRef.current = queries;

  const data = useMemo(() => {
    if (!isFetched && !allowPartial) return [];

    const poolsByPath = new Map<string, PoolModel>();
    for (const pool of pools) {
      if (pool) poolsByPath.set(pool.poolPath, pool);
    }
    const joined: PoolPositionModel[] = [];
    for (const position of positions ?? []) {
      const pool = poolsByPath.get(position.poolPath);
      if (pool) joined.push(makeDisplayPoolPosition(position, pool));
    }
    return joined;
  }, [allowPartial, isFetched, positions, pools]);

  const refetch = useCallback(async (includeMissing = false) => {
    await Promise.all(poolPaths.map((path, index) => {
      const queryKey = poolDetailQueryKey(currentChainId, path);
      const state = queryClient.getQueryState<PoolModel, Error>(queryKey);
      if (state?.data === undefined && isMissingPoolDetail(state?.error)) {
        return includeMissing ? queriesRef.current[index]?.refetch() : undefined;
      }
      return queryClient.refetchQueries({ queryKey, exact: true });
    }));
  }, [currentChainId, poolPaths, queryClient]);

  return { data, isFetched, isLoading, isError, isMissing, refetch };
};
