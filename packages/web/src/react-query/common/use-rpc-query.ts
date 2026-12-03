import { QueryKey, useQuery, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

export const useRpcQuery = <
  TQueryFnData = unknown,
  TError = unknown,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): UseQueryResult<TData, TError> => {
  const { rpcProvider } = useGnoswapContext();

  return useQuery<TQueryFnData, TError, TData, TQueryKey>({
    ...options,
    enabled: !!rpcProvider && (options.enabled ?? true),
  });
};
