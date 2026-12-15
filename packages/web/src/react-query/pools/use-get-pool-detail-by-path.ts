import { type Query, UseQueryOptions, useQuery, useQueryClient } from "@tanstack/react-query";

import { PoolError } from "@common/errors/pool";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolDetailModel } from "@models/pool/pool-detail-model";

import { useForceRefetchQuery } from "@hooks/common/useForceRefetchQuery";
import { isMissingPoolDetail, poolDetailQueryKey, poolDetailRequestOptions } from "./pool-detail-request";

const REFETCH_INTERVAL = 5_000;

export const useGetPoolDetailByPathWithEmptyPath = (
  path: string | null,
  options?: UseQueryOptions<PoolDetailModel, Error>,
) => {
  const { data, isLoading, isError } = useGetPoolDetailByPath(
    path,
    {
      ...options,
      enabled: !!path,
    },
    false,
  );
  if (!path) {
    return { data: null, isLoading: false, isError: false };
  }

  return { data: path ? data : null, isLoading, isError };
};

export const useGetPoolDetailByPath = (
  path: string | null,
  options?: UseQueryOptions<PoolDetailModel, Error>,
  redirect: boolean = true,
) => {
  const { poolRepository } = useGnoswapContext();
  const { currentChainId } = useWallet();
  const router = useCustomRouter();
  const queryClient = useQueryClient();
  const queryKey = poolDetailQueryKey(currentChainId, path);

  return useQuery<PoolDetailModel, Error>({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!path) {
        throw new PoolError("NOT_FOUND_POOL");
      }
      const data = await poolRepository.getPoolDetailByPoolPath(path, poolDetailRequestOptions(signal));
      return data;
    },
    onError: (err: Error) => {
      if (redirect) {
        if (err instanceof PoolError) {
          router.movePage("EARN");
          return;
        }
      }
    },
    retry: (failureCount, error) => !isMissingPoolDetail(error) && failureCount < 3,
    retryOnMount: !isMissingPoolDetail(queryClient.getQueryState(queryKey)?.error),
    refetchOnMount: (query: Query<PoolDetailModel, Error>) => !isMissingPoolDetail(query.state.error),
    refetchOnReconnect: (query: Query<PoolDetailModel, Error>) => !isMissingPoolDetail(query.state.error),
    refetchInterval: (_data: PoolDetailModel | undefined, query: Query<PoolDetailModel, Error>) =>
      isMissingPoolDetail(query.state.error) ? false : REFETCH_INTERVAL,
    ...options,
  });
};

export const useRefetchGetPoolDetailByPath = (poolPath: string | null | undefined) => {
  const refetchFn = useForceRefetchQuery();
  const { currentChainId } = useWallet();

  const refetchPoolDetails = async () => {
    if (!poolPath) {
      return;
    }

    await refetchFn({
      queryKey: poolDetailQueryKey(currentChainId, poolPath),
      retry: 0,
    });
  };

  return { refetch: refetchPoolDetails };
};
