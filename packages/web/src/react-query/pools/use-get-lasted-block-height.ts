import { UseQueryOptions } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useRpcQuery } from "@query/common";

import { QUERY_KEY } from "../query-keys";

export const useGetLastedBlockHeight = (options?: UseQueryOptions<string, Error>) => {
  const { poolRepository } = useGnoswapContext();

  return useRpcQuery<string, Error>({
    queryKey: [QUERY_KEY.lastedBlockHeight],
    queryFn: async () => {
      const data = await poolRepository.getLatestBlockHeight();

      return data;
    },
    staleTime: Infinity,
    refetchOnMount: true,
    refetchOnReconnect: true,
    keepPreviousData: true,
    ...options,
  });
};
