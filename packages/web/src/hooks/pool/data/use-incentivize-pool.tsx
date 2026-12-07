import { useMemo } from "react";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { IncentivizePoolCardInfo } from "@models/pool/info/pool-card-info";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { PoolModel } from "@models/pool/pool-model";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { PoolPageParams } from "@repositories/pool/pool-repository";

const EMPTY_POOLS: PoolModel[] = [];

export const useIncentivizePool = (params: Omit<PoolPageParams, "incentivized">) => {
  const { data: page, isLoading, isFetched, isError, refetch } = useGetPoolPage({ ...params, incentivized: true });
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
    totalCount: page?.totalCount ?? 0,
    isLoading,
    isFetched,
    isError: isError && !page,
    refetch,
  };
};
