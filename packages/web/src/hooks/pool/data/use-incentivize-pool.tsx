import { useMemo } from "react";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { IncentivizePoolCardInfo } from "@models/pool/info/pool-card-info";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { useGetIncentivizePoolList } from "@query/pools";

export const useIncentivizePool = (address?: string) => {
  const { data: pools, isLoading, isFetched, isError } = useGetIncentivizePoolList(address);
  const { getGnotPath } = useGnotToGnot();

  const incentivizePools: IncentivizePoolCardInfo[] = useMemo(() => {
    const mappedPools = (pools ?? []).map(PoolMapper.toCardInfo);
    mappedPools.sort((x, y) => Number(y.tvl) - Number(x.tvl));
    return mappedPools.map((item: IncentivizePoolCardInfo) => {
      return {
        ...item,
        tokenA: {
          ...item.tokenA,
          symbol: getGnotPath(item.tokenA).symbol,
          displaySymbol: getGnotPath(item.tokenA).displaySymbol,
          logoURI: getGnotPath(item.tokenA).logoURI,
          name: getGnotPath(item.tokenA).name,
        },
        tokenB: {
          ...item.tokenB,
          symbol: getGnotPath(item.tokenB).symbol,
          displaySymbol: getGnotPath(item.tokenB).displaySymbol,
          logoURI: getGnotPath(item.tokenB).logoURI,
          name: getGnotPath(item.tokenB).name,
        },
      };
    });
  }, [pools, getGnotPath]);

  return {
    data: incentivizePools,
    isLoading,
    isFetched: isFetched && pools !== undefined,
    isError: isError && pools === undefined,
  };
};
