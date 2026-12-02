import { useQuery } from "@tanstack/react-query";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { QUERY_KEY } from "@query/query-keys";
import { PoolDetailModel } from "@models/pool/pool-detail-model";

interface UseGetPoolFromDbOptions {
  enabled?: boolean;
  refetchInterval?: number | false | ((data: PoolDetailModel | null | undefined) => number | false);
}

export const useGetPoolFromDb = (encryptedPoolPath: string | null, options?: UseGetPoolFromDbOptions) => {
  const { poolRepository } = useGnoswapContext();

  return useQuery({
    queryKey: [QUERY_KEY.poolFromDb, encryptedPoolPath],
    queryFn: async (): Promise<PoolDetailModel | null> => {
      if (!encryptedPoolPath) return null;
      return await poolRepository.getPoolDetailByPoolPath(encryptedPoolPath);
    },
    enabled: !!encryptedPoolPath && (options?.enabled ?? true),
    staleTime: 5_000,
    refetchOnMount: true,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval,
  });
};
