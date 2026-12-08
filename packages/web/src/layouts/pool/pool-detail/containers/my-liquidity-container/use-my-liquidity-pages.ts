import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { GetPositionsByAddressResult } from "@repositories/position/response";
import {
  confirmedPositionRemovalsKey,
  ConfirmedPositionRemoval,
  projectConfirmedPositionRemovals,
} from "@utils/position-removal-cache";

export const POSITION_PAGE_SIZE = 20;
const NO_REMOVALS: ConfirmedPositionRemoval[] = [];

export function useMyLiquidityPages({
  address,
  poolPath,
  withClosed,
  totalCount,
  firstPageFetched,
  targetPosition,
}: {
  address: string;
  poolPath: string | null;
  withClosed: boolean;
  totalCount: number;
  firstPageFetched: boolean;
  targetPosition: PositionModel | null;
}) {
  const { positionRepository } = useGnoswapContext();
  const { currentChainId } = useWallet();
  const scope = JSON.stringify([currentChainId, address, poolPath, withClosed]);
  const [pagination, setPagination] = useState({ scope, page: 1 });
  const page = pagination.scope === scope ? pagination.page : 1;
  const pending = useRef(false);

  useEffect(() => {
    pending.current = false;
    setPagination({ scope, page: 1 });
  }, [scope]);

  const { data: removals = NO_REMOVALS } = useQuery<ConfirmedPositionRemoval[]>({
    queryKey: confirmedPositionRemovalsKey(currentChainId, address),
    queryFn: async () => NO_REMOVALS,
    enabled: false,
    initialData: NO_REMOVALS,
    staleTime: Infinity,
    cacheTime: Infinity,
  });

  const pages = useQueries({
    queries: Array.from({ length: page - 1 }, (_, index) => {
      const pageNumber = index + 2;
      return {
        queryKey: [
          QUERY_KEY.positions,
          currentChainId,
          address,
          poolPath || "",
          pageNumber,
          POSITION_PAGE_SIZE,
          withClosed,
          undefined,
          undefined,
          undefined,
          undefined,
        ],
        queryFn: (): Promise<GetPositionsByAddressResult> => positionRepository.getPositionsByAddress(address, {
          poolPath: poolPath ? encodeURIComponent(poolPath) : undefined,
          page: pageNumber,
          limit: POSITION_PAGE_SIZE,
          withClosed,
        }),
        enabled: !!address && !!poolPath,
        keepPreviousData: false,
        refetchInterval: 5_000,
        refetchOnMount: true,
        refetchOnReconnect: true,
        retry: false,
      };
    }),
  });

  const isFetchingPage = pages.some(result => !result.data && result.isFetching);
  useEffect(() => {
    if (!isFetchingPage) pending.current = false;
  }, [isFetchingPage, page, scope]);

  const failedPage = pages.find(result => result.isError);
  const lastPage = pages[pages.length - 1]?.data;
  const hasMore = firstPageFetched && page * POSITION_PAGE_SIZE < totalCount &&
    (page === 1 || lastPage === undefined || lastPage.positions.length > 0);

  const positions = useMemo(() => {
    const rows = pages.flatMap(result => result.data?.positions ?? []);
    if (targetPosition && targetPosition.poolPath === poolPath && targetPosition.owner.toLowerCase() === address.toLowerCase()) {
      rows.push(targetPosition);
    }
    return projectConfirmedPositionRemovals({ positions: rows, totalCount: rows.length }, removals, withClosed)?.positions ?? [];
  }, [address, pages, poolPath, removals, targetPosition, withClosed]);

  const pageNumbers = useMemo(() => {
    const result = new Map<string, number>();
    pages.forEach((pageResult, index) => {
      pageResult.data?.positions.forEach(position => {
        if (!result.has(position.lpTokenId)) result.set(position.lpTokenId, index + 2);
      });
    });
    return result;
  }, [pages]);

  const loadMore = useCallback(() => {
    if (pending.current) return;
    if (failedPage) {
      pending.current = true;
      void failedPage.refetch().finally(() => { pending.current = false; });
      return;
    }
    if (!hasMore || isFetchingPage) return;
    pending.current = true;
    setPagination(previous => ({ scope, page: previous.scope === scope ? previous.page + 1 : 2 }));
  }, [failedPage, hasMore, isFetchingPage, scope]);

  return { positions, pageNumbers, hasMore, isFetchingPage, isError: !!failedPage, loadMore };
}
