import { useQuery, UseQueryOptions } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { isTokenTradable } from "@models/token/token-model";
import { TokenListResponse } from "@repositories/token";

import { QUERY_KEY } from "../query-keys";

const selectTradable = (data: TokenListResponse) =>
  data.tokens.every(isTokenTradable) ? data : { ...data, tokens: data.tokens.filter(isTokenTradable) };

/**
 * Tokens the API reports as tradable, for lists that offer tokens to trade.
 * It has its own cache entry, so the full token list that lookups and Assets rely on is never narrowed.
 */
export const useGetTradableTokens = (showUnverified: boolean, options?: UseQueryOptions<TokenListResponse, Error>) => {
  const { tokenRepository } = useGnoswapContext();

  return useQuery<TokenListResponse, Error>({
    queryKey: [QUERY_KEY.tradableTokens, showUnverified],
    queryFn: () => tokenRepository.getTokens(showUnverified, { tradable: true }),
    select: selectTradable,
    staleTime: Infinity,
    ...options,
  });
};
