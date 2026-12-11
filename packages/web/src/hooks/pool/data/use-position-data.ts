import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useCallback, useMemo } from "react";
import { useGetPositionsByAddress, useMakePoolPositions } from "@query/positions";
import { useLoading } from "@hooks/common/use-loading";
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
  scopeId?: string;
  queryScope?: number;
  queryOption?: Omit<UseQueryOptions<GetPositionsByAddressResult, Error>, "queryKey" | "queryFn">;
}

export const usePositionData = (options?: UsePositionDataOption) => {
  const { account, connected: walletConnected } = useWallet();
  const { pools, loading: isLoadingPool, isFetchedPools, isError: isPoolError } = usePoolData();

  const fetchedAddress = useMemo(() => {
    return options?.address || account?.address;
  }, [account?.address, options?.address]);

  const {
    data,
    refetch,
    isError,
    isFetched: isFetchedPosition,
    isFetching: isFetchingPosition,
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

  const { totalCount: totalPositionCount = 0, positions: rawPositions = [] } = data ?? {};
  // Never treat a completed failed request as an empty result.
  const hasPositionData = data !== undefined;
  const isPositionDataAvailable = hasPositionData;

  const { isLoading: isCommonLoading } = useLoading();

  const {
    data: positions = [],
    isFetched: isFetchedPoolPositions,
    isLoading: isLoadingPoolPositions,
  } = useMakePoolPositions(rawPositions, pools, isPositionDataAvailable, isFetchedPools, options?.scopeId || "");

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

  const loading = useMemo(() => {
    return (
      (isLoadingPool || isLoadingPosition || isCommonLoading || isLoadingPoolPositions) && walletConnected && !!account
    );
  }, [isCommonLoading, isLoadingPool, isLoadingPoolPositions, isLoadingPosition, walletConnected, account]);

  return {
    availableStake,
    isError: isError || isPoolError,
    hasPositionData,
    isFetchingWithoutData: isFetchingPosition && data === undefined,
    isFetchingPosition,
    positions,
    totalPositionCount,
    refetch,
    checkStakedPool,
    getPositions,
    isFetchedPosition: isFetchedPosition && hasPositionData && isFetchedPoolPositions,
    isPositionDataAvailable: isPositionDataAvailable && isFetchedPoolPositions,
    loading,
    isLoadingPool,
  };
};
