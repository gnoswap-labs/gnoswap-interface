import { useQuery } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { MarketTokenListRequest, MarketTokenListResponse } from "@repositories/token";
import { QUERY_KEY } from "../query-keys";

export const useGetMarketTokens = (params: MarketTokenListRequest) => {
  const { tokenRepository } = useGnoswapContext();

  return useQuery<MarketTokenListResponse, Error>({
    queryKey: [QUERY_KEY.marketTokens, params],
    queryFn: () => tokenRepository.getMarketTokens(params),
    refetchInterval: 5_000,
    staleTime: Infinity,
    keepPreviousData: false,
  });
};
