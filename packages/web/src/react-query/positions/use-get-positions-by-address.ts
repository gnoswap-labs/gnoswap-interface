import { useQuery, useQueryClient, UseQueryOptions } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PositionModel } from "@models/position/position-model";
import { GetPositionsByAddressResult } from "@repositories/position/response";
import {
  confirmedPositionRemovalsKey,
  ConfirmedPositionRemoval,
  projectConfirmedPositionRemovals,
  reconcileConfirmedPositionRemovals,
} from "@utils/position-removal-cache";

import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 5_000;
const REMOVAL_EVIDENCE_TIMEOUT = 2_000;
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
  /** API option: true selects staked positions; false selects unstaked positions. */
  staked?: boolean;
  /** When true, fetch every page instead of a single `page` / `limit` window. */
  fetchAll?: boolean;
  queryScope?: number;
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
      props?.staked,
      ...(props?.queryScope === undefined ? [] : ["scope", props.queryScope]),
    ],
    async ({ signal }) => {
      if (!address) {
        return { positions: [], totalCount: 0 };
      }

      const filterOptions = {
        poolPath: poolPath ? encodeURIComponent(poolPath) : undefined,
        withClosed: props?.withClosed,
        withAvailableStake: props?.withAvailableStake,
        stakedOnly: props?.stakedOnly,
        staked: props?.staked,
      };

      const addRemovalEvidence = async (result: GetPositionsByAddressResult) => {
        if (signal?.aborted || (props?.staked === undefined && props?.stakedOnly !== true && !props?.withAvailableStake)) {
          return result;
        }

        const pending = queryClient.getQueryData<ConfirmedPositionRemoval[]>(
          confirmedPositionRemovalsKey(currentChainId, address),
        );
        const missingIds = new Set(
          pending?.filter(removal =>
            removal.indexedAt !== null &&
            (!poolPath || poolPath === removal.poolPath) &&
            !result.positions.some(position => position.lpTokenId === removal.lpTokenId && position.poolPath === removal.poolPath),
          ).map(removal => removal.lpTokenId),
        );
        if (!missingIds.size) return result;

        // Filtered absence alone cannot distinguish a removal from a stake.
        // Bound only these optional lookups, and keep any evidence that arrives in time.
        let stopWaiting!: () => void;
        const deadline = new Promise<undefined>(resolve => {
          stopWaiting = () => resolve(undefined);
        });
        const timer = setTimeout(stopWaiting, REMOVAL_EVIDENCE_TIMEOUT);
        signal?.addEventListener("abort", stopWaiting, { once: true });
        if (signal?.aborted) stopWaiting();
        try {
          const evidence = (await Promise.all(
            [...missingIds].map(id => Promise.race([
              positionRepository.getPositionById(id, REMOVAL_EVIDENCE_TIMEOUT).catch(() => undefined),
              deadline,
            ])),
          )).filter((position): position is PositionModel => position !== undefined);
          return evidence.length ? { ...result, removalEvidence: evidence } : result;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener("abort", stopWaiting);
        }
      };

      try {
        if (props?.fetchAll) {
          const result = await positionRepository.getAllPositionsByAddress(address, filterOptions);
          return await addRemovalEvidence(result);
        }
        const window = await positionRepository.getPositionsByAddress(address, {
          ...filterOptions,
          page: props?.page,
          limit: props?.limit,
        });
        if (signal?.aborted) return window;
        if ((props?.page ?? 1) === 1 && window.positions.length === window.totalCount) {
          return await addRemovalEvidence(window);
        }
        const pending = queryClient.getQueryData<ConfirmedPositionRemoval[]>(confirmedPositionRemovalsKey(currentChainId, address));
        const missing = pending?.some(removal =>
          (!poolPath || poolPath === removal.poolPath) &&
          !window.positions.some(position => position.lpTokenId === removal.lpTokenId && position.poolPath === removal.poolPath),
        );
        if (!missing) return window;

        // A partial page cannot tell whether an off-page position is still in
        // the server total. Read the full result only while that is ambiguous.
        const full = await positionRepository.getAllPositionsByAddress(address, filterOptions).catch(() => undefined);
        if (!full) return window;
        if (full.positions.length !== full.totalCount) return window;
        const start = ((props?.page ?? 1) - 1) * (props?.limit ?? 0);
        const result = await addRemovalEvidence(full);
        return {
          ...result,
          positions: props?.limit ? full.positions.slice(start, start + props.limit) : window.positions,
          completePositions: full.positions,
        };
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
    reconcileConfirmedPositionRemovals(queryClient, currentChainId, address, removals);
  }, [
    address,
    currentChainId,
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
