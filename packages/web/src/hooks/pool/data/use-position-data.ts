import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useCallback, useMemo, useRef } from "react";
import { useGetPositionsByAddress, useMakePoolPositions } from "@query/positions";
import { UseQueryOptions } from "@tanstack/react-query";
import { GetPositionsByAddressResult } from "@repositories/position/response";

export interface UsePositionDataOption {
  address?: string;
  poolPath?: string | null;
  page?: number;
  limit?: number;
  /** API option: when true, include closed positions in the server response. */
  withClosed?: boolean;
  withAvailableStake?: boolean;
  /** API option: when true, only include staked positions. */
  stakedOnly?: boolean;
  /** API option: true selects staked positions; false selects unstaked positions. */
  staked?: boolean;
  /** When true, fetch every page instead of a single `page` / `limit` window. */
  fetchAll?: boolean;
  /** Omit pool lookups when only the position count is needed. */
  includePoolDetails?: boolean;
  /** Allow a missing pool detail to be retried when this view mounts. */
  retryMissingPoolDetails?: boolean;
  /** Allow display of hydrated rows while other pool details are unavailable. */
  allowPartialPoolDetails?: boolean;
  queryScope?: number;
  queryOption?: Omit<UseQueryOptions<GetPositionsByAddressResult, Error>, "queryKey" | "queryFn">;
}

export const usePositionData = (options?: UsePositionDataOption) => {
  const { account, connected: walletConnected, currentChainId } = useWallet();

  const fetchedAddress = useMemo(() => {
    return options?.address || account?.address;
  }, [account?.address, options?.address]);

  const {
    data: queryData,
    refetch: refetchPositions,
    isError: isPositionError,
    isFetched: isFetchedPosition,
    isFetching: isFetchingPosition,
    isPreviousData,
    isLoading: isLoadingPosition,
  } = useGetPositionsByAddress({
    address: fetchedAddress as string,
    poolPath: options?.poolPath,
    page: options?.page,
    limit: options?.limit,
    withClosed: options?.withClosed,
    withAvailableStake: options?.withAvailableStake,
    stakedOnly: options?.stakedOnly,
    staked: options?.staked,
    fetchAll: options?.fetchAll,
    queryScope: options?.queryScope,
  }, options?.queryOption);

  const scope = JSON.stringify([currentChainId, fetchedAddress, options?.poolPath || ""]);
  const dataScope = useRef<string>();
  if (!isPreviousData && queryData !== undefined) dataScope.current = scope;
  const data = isPreviousData && dataScope.current !== scope ? undefined : queryData;

  const { totalCount: totalPositionCount = 0, positions: rawPositions = [] } = data ?? {};
  // Never treat a completed failed request as an empty result.
  const hasPositionData = data !== undefined;
  const isPositionDataAvailable = hasPositionData;
  const isPositionMembershipReady =
    isFetchedPosition && !isPreviousData && hasPositionData && !isPositionError && !isFetchingPosition;

  const {
    data: positions,
    isFetched: arePoolDetailsFetched,
    isLoading: isLoadingPool,
    isError: isPoolError,
    isMissing: isPoolMissing,
    refetch: refetchPools,
  } = useMakePoolPositions(
    rawPositions,
    isPositionDataAvailable && options?.includePoolDetails !== false,
    options?.retryMissingPoolDetails,
    options?.allowPartialPoolDetails,
  );
  const isFetchedPoolPositions = options?.includePoolDetails === false || arePoolDetailsFetched;

  const refetch = useCallback(async (includeMissingPools = false) => {
    const [result] = await Promise.all([refetchPositions(), refetchPools(includeMissingPools)]);
    return result;
  }, [refetchPositions, refetchPools]);

  const availableStake = useMemo(() => {
    if (!isFetchedPoolPositions) {
      return false;
    }
    const unstakedPositions = positions.filter(position => !position.staked);
    return unstakedPositions.length > 0;
  }, [isFetchedPoolPositions, positions]);

  const checkStakedPool = useCallback(
    (poolPath: string | null) => {
      if (!poolPath) {
        return false;
      }
      if (!isFetchedPoolPositions) {
        return false;
      }
      const stakedPoolPaths = positions.filter(position => position.staked).map(position => position.poolPath);
      return stakedPoolPaths.includes(poolPath);
    },
    [isFetchedPoolPositions, positions],
  );

  const getPositions = useCallback(() => {
    if (!isFetchedPoolPositions) {
      return [];
    }
    return positions;
  }, [isFetchedPoolPositions, positions]);

  const loading = (isLoadingPool || isLoadingPosition) && (!!options?.address || (walletConnected && !!account));

  return {
    availableStake,
    isError: isPositionError || isPoolError,
    isPoolError,
    isPoolMissing,
    hasPositionData,
    isFetchingWithoutData: isFetchingPosition && data === undefined,
    isFetchingPosition,
    isPositionMembershipReady,
    rawPositions,
    positions,
    totalPositionCount,
    refetch,
    refetchPools,
    checkStakedPool,
    getPositions,
    isFetchedPosition: isFetchedPosition && !isPreviousData && hasPositionData && isFetchedPoolPositions,
    isPositionDataAvailable: isPositionDataAvailable && isFetchedPoolPositions,
    loading,
    isLoadingPool,
  };
};
