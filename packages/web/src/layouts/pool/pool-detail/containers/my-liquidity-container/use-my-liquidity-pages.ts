import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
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

type PageData = GetPositionsByAddressResult | undefined;

const pageSignature = (data: PageData) =>
  data ? JSON.stringify([data.totalCount, data.positions.map(position => position.lpTokenId)]) : null;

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
  const queryClient = useQueryClient();
  const scope = JSON.stringify([currentChainId, address, poolPath, withClosed]);
  const [pagination, setPagination] = useState({ scope, page: 1 });
  const [reconcilingScope, setReconcilingScope] = useState<string | null>(null);
  const page = pagination.scope === scope ? pagination.page : 1;
  const pending = useRef(false);
  const sync = useRef({
    scope,
    active: true,
    running: false,
    firstSignature: null as string | null,
    pages: [] as PageData[],
  });
  if (sync.current.scope !== scope) {
    sync.current = { scope, active: true, running: false, firstSignature: null, pages: [] };
  }

  useEffect(() => {
    pending.current = false;
    setReconcilingScope(null);
    setPagination({ scope, page: 1 });
    const current = sync.current;
    current.active = true;
    return () => { current.active = false; };
  }, [scope]);

  const pageKey = useCallback((pageNumber: number) => [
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
  ], [address, currentChainId, poolPath, withClosed]);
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
        queryKey: pageKey(pageNumber),
        queryFn: (): Promise<GetPositionsByAddressResult> => positionRepository.getPositionsByAddress(address, {
          poolPath: poolPath ? encodeURIComponent(poolPath) : undefined,
          page: pageNumber,
          limit: POSITION_PAGE_SIZE,
          withClosed,
        }),
        enabled: !!address && !!poolPath,
        refetchInterval: false as const,
        keepPreviousData: false,
        refetchOnMount: true,
        refetchOnReconnect: true,
        retry: false,
      };
    }),
  });

  const lastRefreshPage = Math.min(page, Math.ceil(totalCount / POSITION_PAGE_SIZE));
  useEffect(() => {
    if (lastRefreshPage < 2 || !address || !poolPath) return;
    let nextPage = 2;
    let refreshing = false;
    // One extra request per interval regardless of how many pages are open.
    const timer = window.setInterval(() => {
      if (document.hidden || refreshing || sync.current.running) return;
      const key = pageKey(nextPage);
      nextPage = nextPage === lastRefreshPage ? 2 : nextPage + 1;
      const state = queryClient.getQueryState(key);
      if (state?.status !== "success" || state.fetchStatus !== "idle") return;
      refreshing = true;
      void queryClient.refetchQueries({ queryKey: key, exact: true, type: "active" })
        .finally(() => { refreshing = false; });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [address, lastRefreshPage, pageKey, poolPath, queryClient]);

  const pageDataRef = useRef<{ scope: string; pages: PageData[] }>({ scope, pages: [] });
  if (
    pageDataRef.current.scope !== scope ||
    pageDataRef.current.pages.length !== pages.length ||
    pages.some((result, index) => result.data !== pageDataRef.current.pages[index])
  ) {
    pageDataRef.current = { scope, pages: pages.map(result => result.data) };
  }
  const pageData = pageDataRef.current.pages;
  // The parent observes this exact first-page query; use its raw snapshot rather
  // than the removal-projected and pool-converted rows when comparing offsets.
  const firstPageState = queryClient.getQueryState<GetPositionsByAddressResult>(pageKey(1));
  const firstPage = firstPageState?.data;
  const firstSignature = useMemo(() => pageSignature(firstPage), [firstPage]);
  const failedPage = pages.find(result => result.isError);
  const isFetchingQueries = pages.some(result => result.isFetching);
  const isFetchingPage = isFetchingQueries || reconcilingScope === scope;

  useEffect(() => {
    if (!isFetchingPage) pending.current = false;
  }, [isFetchingPage, page, scope]);

  const { inconsistent, uniqueCount, latestTotal } = useMemo(() => {
    const loaded = firstPage ? [firstPage, ...pageData.filter((data): data is GetPositionsByAddressResult => !!data)] : [];
    const ids = new Set<string>();
    let inconsistent = false;
    loaded.forEach((data, index) => {
      if (data.totalCount !== firstPage?.totalCount) inconsistent = true;
      if (data.positions.length < Math.min(POSITION_PAGE_SIZE, Math.max(0, data.totalCount - index * POSITION_PAGE_SIZE))) {
        inconsistent = true;
      }
      data.positions.forEach(position => {
        if (ids.has(position.lpTokenId)) inconsistent = true;
        ids.add(position.lpTokenId);
      });
    });
    let latest = firstPage;
    for (let index = pageData.length - 1; index >= 0; index -= 1) {
      if (pageData[index]) {
        latest = pageData[index];
        break;
      }
    }
    return { inconsistent, uniqueCount: ids.size, latestTotal: latest?.totalCount ?? totalCount };
  }, [firstPage, pageData, totalCount]);

  // Each detected inconsistency gets one bounded pass. Persistently inconsistent
  // responses remain retryable instead of starting another automatic pass.
  const reconcile = useCallback((includeFirst: boolean) => {
    const current = sync.current;
    if (current.running) return;
    current.running = true;
    setReconcilingScope(scope);
    const refresh = async () => {
      for (let pageNumber = includeFirst ? 1 : 2; pageNumber <= page; pageNumber += 1) {
        if (!current.active || sync.current !== current) break;
        await queryClient.refetchQueries({ queryKey: pageKey(pageNumber), exact: true, type: "active" });
      }
    };
    const finish = () => {
      if (!current.active || sync.current !== current) return;
      current.firstSignature = pageSignature(queryClient.getQueryData<GetPositionsByAddressResult>(pageKey(1)));
      current.pages = Array.from({ length: page - 1 }, (_, index) =>
        queryClient.getQueryData<GetPositionsByAddressResult>(pageKey(index + 2)),
      );
      current.running = false;
      setReconcilingScope(null);
    };
    void refresh().then(finish, finish);
  }, [page, pageKey, queryClient, scope]);

  useEffect(() => {
    const current = sync.current;
    if (current.running || isFetchingQueries || firstPageState?.fetchStatus === "fetching" || failedPage ||
      firstPageState?.status === "error") return;
    if (pageData.some((data, index) =>
      data !== queryClient.getQueryData<GetPositionsByAddressResult>(pageKey(index + 2)),
    )) return;

    const firstChanged = current.firstSignature !== null && firstSignature !== current.firstSignature;
    const pagesChanged = current.pages.length !== pageData.length ||
      pageData.some((data, index) => data !== current.pages[index]);
    current.firstSignature = firstSignature;
    current.pages = pageData;

    if (firstPage && pageData.length && pageData.every(Boolean) &&
      (firstChanged || (pagesChanged && inconsistent))) {
      reconcile(!firstChanged);
    }
  }, [
    failedPage,
    firstPage,
    firstPageState?.fetchStatus,
    firstPageState?.status,
    firstSignature,
    inconsistent,
    isFetchingQueries,
    pageData,
    pageKey,
    queryClient,
    reconcile,
  ]);

  const incomplete = !!firstPage && pageData.length > 0 && pageData.every(Boolean) &&
    page * POSITION_PAGE_SIZE >= latestTotal && uniqueCount < latestTotal;
  const hasMore = firstPageFetched && page * POSITION_PAGE_SIZE < latestTotal;

  const positions = useMemo(() => {
    const rows = pageData.flatMap(data => data?.positions ?? []);
    if (targetPosition && targetPosition.poolPath === poolPath && targetPosition.owner.toLowerCase() === address.toLowerCase()) {
      rows.push(targetPosition);
    }
    return projectConfirmedPositionRemovals({ positions: rows, totalCount: rows.length }, removals, withClosed)?.positions ?? [];
  }, [address, pageData, poolPath, removals, targetPosition, withClosed]);

  const pageNumbers = useMemo(() => {
    const result = new Map<string, number>();
    pageData.forEach((data, index) => {
      data?.positions.forEach(position => {
        if (!result.has(position.lpTokenId)) result.set(position.lpTokenId, index + 2);
      });
    });
    return result;
  }, [pageData]);

  const loadMore = useCallback(() => {
    if (pending.current || sync.current.running || isFetchingPage) return;
    if (failedPage) {
      pending.current = true;
      void failedPage.refetch().finally(() => { pending.current = false; });
      return;
    }
    if (incomplete) {
      reconcile(true);
      return;
    }
    if (!hasMore) return;
    pending.current = true;
    setPagination(previous => ({ scope, page: previous.scope === scope ? previous.page + 1 : 2 }));
  }, [failedPage, hasMore, incomplete, isFetchingPage, reconcile, scope]);

  return { positions, pageNumbers, hasMore, isFetchingPage, isError: !!failedPage || incomplete, loadMore };
}
