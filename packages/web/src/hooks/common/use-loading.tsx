import { useGetDashboardVolume } from "@query/dashboard";
import { useGetPoolList } from "@query/pools";
import { useGetChainInfo, useGetTokens, useGetAllTokenPrices } from "@query/token";
import { useGetLaunchpadActiveProjects } from "@query/launchpad/use-get-launchpad-active-projects";

export const useLoading = () => {
  const { isFetched: isFetchedChainData } = useGetChainInfo();
  const { isFetched: isFetchedTokenData } = useGetTokens(true);
  const { isFetched: isFetchedTokenPrices } = useGetAllTokenPrices();
  const { isFetched: isFetchedPoolData } = useGetPoolList({ enabled: false });
  const { isFetched: isFetchedDashboardVolume } = useGetDashboardVolume({
    enabled: false,
  });
  const { isFetched: isFetchedLaunchpadProjectList } = useGetLaunchpadActiveProjects({ enabled: false });

  const isLoading = false;
  const isLoadingTokens = !isFetchedTokenData || !isFetchedTokenPrices;
  const isLoadingPools = !isFetchedPoolData;
  const isLoadingTrendingTokens = !isFetchedTokenData || !isFetchedTokenPrices || !isFetchedChainData;
  const isLoadingHighestAPRPools = !isFetchedPoolData;
  const isLoadingChainData = !isFetchedChainData;
  const isLoadingDashboardStats = !isFetchedDashboardVolume;
  const isLoadingLaunchpadProjectList = !isFetchedLaunchpadProjectList;

  return {
    isLoading,
    isLoadingTokens,
    isLoadingPools,
    isLoadingTrendingTokens,
    isLoadingHighestAPRPools,
    isLoadingChainData,
    isLoadingDashboardStats,
    isLoadingLaunchpadProjectList,
  };
};
