import { useQuery, UseQueryOptions } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { QUERY_KEY } from "../query-keys";

export const useGetSwapFee = (options?: UseQueryOptions<number, Error>) => {
  const { swapRouterRepository, currentChainId } = useGnoswapContext();

  return useQuery<number, Error>({
    queryKey: [QUERY_KEY.swapFee, currentChainId],
    queryFn: async () => {
      const res = await swapRouterRepository.callGetSwapFee();

      return res;
    },
    ...options,
  });
};
