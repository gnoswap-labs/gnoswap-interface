import { QueryKey, useQuery, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

export const useRpcQuery = <
  TQueryFnData = unknown,
  TError = unknown,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): UseQueryResult<TData, TError> => {
  const { rpcProvider, currentChainId } = useGnoswapContext();
  const baseQueryKey = options.queryKey ?? [];
  const queryKey = (currentChainId && !baseQueryKey.includes(currentChainId)
    ? [...baseQueryKey, currentChainId]
    : baseQueryKey) as unknown as TQueryKey;

  const result = useQuery<TQueryFnData, TError, TData, TQueryKey>({
    ...options,
    queryKey,
    enabled: !!rpcProvider && (options.enabled ?? true),
  });

  const rpcProviderRef = useRef(rpcProvider);
  rpcProviderRef.current = rpcProvider;

  const resultRef = useRef(result);
  resultRef.current = result;

  const { refetch: queryRefetch } = result;
  const refetch = useCallback<UseQueryResult<TData, TError>["refetch"]>(
    (...args) => {
      if (!rpcProviderRef.current) {
        return Promise.resolve(resultRef.current);
      }
      return queryRefetch(...args);
    },
    [queryRefetch],
  );

  return useMemo(
    () =>
      new Proxy(result, {
        get(target, prop, receiver) {
          if (prop === "refetch") {
            return refetch;
          }
          return Reflect.get(target, prop, receiver);
        },
      }),
    [result, refetch],
  );
};
