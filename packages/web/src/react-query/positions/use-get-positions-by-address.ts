import { useQuery, useQueryClient, UseQueryOptions } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { GetPositionsByAddressResult } from "@repositories/position/response";
import {
  confirmedPositionRemovalsKey,
  ConfirmedPositionRemoval,
  projectConfirmedPositionRemovals,
  reconcileConfirmedPositionRemovals,
} from "@utils/position-removal-cache";

import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 5_000;
const NO_REMOVALS: ConfirmedPositionRemoval[] = [];

interface UseGetPositionsByAddressProps {
  address?: string;
  poolPath?: string | null;
  page?: number;
  limit?: number;
  /** API option: when true, include closed positions in the server response. */
  withClosed?: boolean;
  withAvailableStake?: boolean;
  /** API option: when true, only include staked positions. */
  stakedOnly?: boolean;
  /** When true, fetch every page instead of a single `page` / `limit` window. */
  fetchAll?: boolean;
}

export const useGetPositionsByAddress = (
  props?: UseGetPositionsByAddressProps,
  options?: Omit<
    UseQueryOptions<GetPositionsByAddressResult, Error, GetPositionsByAddressResult>,
    "queryKey" | "queryFn"
  >,
) => {
  const { positionRepository } = useGnoswapContext();
  const { account, currentChainId } = useWallet();
  const queryClient = useQueryClient();

  const address = useMemo(() => {
    return props?.address || account?.address || "";
  }, [account?.address, props?.address]);

  const poolPath = useMemo(() => {
    return props?.poolPath || "";
  }, [props?.poolPath]);

  const { data: removals = NO_REMOVALS } = useQuery<ConfirmedPositionRemoval[]>({
    queryKey: confirmedPositionRemovalsKey(currentChainId, address),
    queryFn: async () => NO_REMOVALS,
    enabled: false,
    initialData: NO_REMOVALS,
    staleTime: Infinity,
    cacheTime: Infinity,
  });

  const query = useQuery<GetPositionsByAddressResult, Error, GetPositionsByAddressResult>(
    [
      QUERY_KEY.positions,
      currentChainId,
      address,
      poolPath,
      props?.page,
      props?.limit,
      props?.withClosed,
      props?.withAvailableStake,
      props?.stakedOnly,
      props?.fetchAll,
    ],
    async () => {
      if (!address) {
        return { positions: [], totalCount: 0 };
      }

      const filterOptions = {
        poolPath: poolPath ? encodeURIComponent(poolPath) : undefined,
        withClosed: props?.withClosed,
        withAvailableStake: props?.withAvailableStake,
        stakedOnly: props?.stakedOnly,
      };

      try {
        if (props?.fetchAll) {
          return await positionRepository.getAllPositionsByAddress(address, filterOptions);
        }
        return await positionRepository.getPositionsByAddress(address, {
          ...filterOptions,
          page: props?.page,
          limit: props?.limit,
        });
      } catch (error) {
        console.error("Failed to fetch positions:", error);
        throw error;
      }
    },
    {
      keepPreviousData: false,
      refetchInterval: REFETCH_INTERVAL,
      refetchOnMount: true,
      refetchOnReconnect: true,
      ...options,
    },
  );

  useEffect(() => {
    if (!query.data || !removals.length) return;
    reconcileConfirmedPositionRemovals(queryClient, currentChainId, address, removals, query.data, query.dataUpdatedAt, {
      poolPath,
      withClosed: props?.withClosed,
      fetchAll: props?.fetchAll,
      stakedOnly: props?.stakedOnly,
      withAvailableStake: props?.withAvailableStake,
    });
  }, [
    address,
    currentChainId,
    poolPath,
    props?.fetchAll,
    props?.stakedOnly,
    props?.withAvailableStake,
    props?.withClosed,
    query.data,
    query.dataUpdatedAt,
    queryClient,
    removals,
  ]);

  const data = useMemo(
    () => projectConfirmedPositionRemovals(query.data, removals, props?.withClosed),
    [props?.withClosed, query.data, removals],
  );
  return { ...query, data };
};
