import { useQuery, UseQueryOptions } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";

import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 60_000;

/** Claimable and claimed rewards of the connected wallet across LP, governance, and launchpad. */
export const useGetPortfolioRewards = (options?: UseQueryOptions<PortfolioRewardsModel | null, Error>) => {
  const { portfolioRepository } = useGnoswapContext();
  const { account, currentChainId, availNetwork } = useWallet();
  const address = account?.address ?? "";

  return useQuery<PortfolioRewardsModel | null, Error>({
    queryKey: [QUERY_KEY.portfolioRewards, currentChainId, address],
    queryFn: async () => {
      if (!availNetwork || !address) {
        return null;
      }

      return portfolioRepository.getRewardsByAddress(address);
    },
    keepPreviousData: false,
    refetchInterval: REFETCH_INTERVAL,
    refetchOnMount: true,
    refetchOnReconnect: true,
    ...options,
  });
};
