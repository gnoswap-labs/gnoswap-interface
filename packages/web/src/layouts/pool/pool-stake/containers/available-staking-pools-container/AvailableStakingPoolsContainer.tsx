import React, { useCallback, useEffect, useState } from "react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { useIncentivizePool } from "@hooks/pool/data/use-incentivize-pool";

import AvailableStakingPools, {
  AvailableStakingPoolsSortKey,
  SortDirection,
} from "../../components/available-staking-pools/AvailableStakingPools";

interface SortState {
  key: AvailableStakingPoolsSortKey;
  direction: SortDirection;
}

const DEFAULT_SORT: SortState = { key: "tvl", direction: "desc" };

const AvailableStakingPoolsContainer: React.FC = () => {
  const router = useCustomRouter();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const { data: incentivizePools, totalCount, isLoading, isFetched, isError, refetch } = useIncentivizePool({
    page,
    limit: 10,
    sortBy: sort.key === "poolName" ? "pairName" : sort.key,
    sortDir: sort.direction,
  });

  useEffect(() => {
    const lastPage = Math.max(1, Math.ceil(totalCount / 10));
    if (isFetched && !isError && page > lastPage) setPage(lastPage);
  }, [isError, isFetched, page, totalCount]);

  const onChangeSort = useCallback((key: AvailableStakingPoolsSortKey) => {
    setPage(1);
    setSort(prev => {
      // Different column: start at DESC.
      if (prev.key !== key) {
        return { key, direction: "desc" };
      }
      // Same column cycle: DESC -> ASC -> DEFAULT (TVL desc).
      if (prev.direction === "desc") {
        return { key, direction: "asc" };
      }
      return DEFAULT_SORT;
    });
  }, []);

  const onSelectPool = useCallback(
    (selectedPoolPath: string) => {
      router.movePageWithPoolPath("POOL", selectedPoolPath, "staking");
    },
    [router],
  );

  return (
    <AvailableStakingPools
      pools={incentivizePools}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      onSelectPool={onSelectPool}
      sortKey={sort.key}
      sortDirection={sort.direction}
      onChangeSort={onChangeSort}
      page={page}
      totalPage={Math.ceil(totalCount / 10)}
      onPageChange={setPage}
    />
  );
};

export default AvailableStakingPoolsContainer;
