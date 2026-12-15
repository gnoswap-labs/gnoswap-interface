import { UseQueryOptions, useQuery } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { PoolPage, PoolPageParams } from "@repositories/pool/pool-repository";

import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 60_000;

export const useGetPoolPage = (params: PoolPageParams, options?: UseQueryOptions<PoolPage, Error>) => {
  const { poolRepository } = useGnoswapContext();

  return useQuery<PoolPage, Error>({
    queryKey: [QUERY_KEY.pools, "page", params],
    queryFn: () => poolRepository.getPoolPage(params),
    refetchInterval: REFETCH_INTERVAL,
    refetchOnMount: true,
    ...options,
  });
};
