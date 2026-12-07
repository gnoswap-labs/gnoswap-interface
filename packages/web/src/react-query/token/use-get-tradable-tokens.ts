import { useQuery, UseQueryOptions } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { TokenListResponse } from "@repositories/token";

import { QUERY_KEY } from "../query-keys";

/**
 * Tokens the API reports as tradable, for lists that offer tokens to trade.
 * It has its own cache entry, so the full token list that lookups and Assets rely on is never narrowed.
 */
export const useGetTradableTokens = (showUnverified: boolean, options?: UseQueryOptions<TokenListResponse, Error>) => {
  const { tokenRepository } = useGnoswapContext();

  return useQuery<TokenListResponse, Error>({
    queryKey: [QUERY_KEY.tradableTokens, showUnverified],
    queryFn: () => tokenRepository.getTokens(showUnverified, { tradable: true }),
    staleTime: Infinity,
    ...options,
  });
};
