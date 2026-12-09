import { useMemo } from "react";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { IncentivizePoolCardInfo } from "@models/pool/info/pool-card-info";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { PoolModel } from "@models/pool/pool-model";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { PoolPageParams } from "@repositories/pool/pool-repository";
import { useRetainedPoolTotal } from "./use-retained-pool-total";

const EMPTY_POOLS: PoolModel[] = [];

export const useIncentivizePool = (params: Omit<PoolPageParams, "incentivized">) => {
  const { data: page, isLoading, isFetched, isSuccess, isError, refetch } = useGetPoolPage({ ...params, incentivized: true });
  const filterKey = JSON.stringify([
    params.limit,
    params.search,
    params.sortBy,
    params.sortDir,
    params.tokenPath,
    params.tokenPathB,
    params.minTvl,
    params.address,
  ]);
  const totalCount = useRetainedPoolTotal(filterKey, page?.totalCount);
  const data = page?.items ?? EMPTY_POOLS;
  const { getGnotPath } = useGnotToGnot();

  const incentivizePools: IncentivizePoolCardInfo[] = useMemo(
    () =>
      data.map(pool => {
        const item = PoolMapper.toCardInfo(pool);
        const tokenA = getGnotPath(item.tokenA);
        const tokenB = getGnotPath(item.tokenB);
        return {
          ...item,
          tokenA: {
            ...item.tokenA,
            symbol: tokenA.symbol,
            displaySymbol: tokenA.displaySymbol,
            logoURI: tokenA.logoURI,
            name: tokenA.name,
          },
          tokenB: {
            ...item.tokenB,
            symbol: tokenB.symbol,
            displaySymbol: tokenB.displaySymbol,
            logoURI: tokenB.logoURI,
            name: tokenB.name,
          },
        };
      }),
    [data, getGnotPath],
  );

  return {
    data: incentivizePools,
    totalCount,
    isLoading,
    isFetched,
    isSuccess,
    isError: isError && !page,
    refetch,
  };
};
