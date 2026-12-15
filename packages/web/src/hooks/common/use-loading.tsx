import { useGetDashboardVolume } from "@query/dashboard";
import { useGetChainInfo, useGetTokens, useGetAllTokenPrices } from "@query/token";
import { useGetLaunchpadActiveProjects } from "@query/launchpad/use-get-launchpad-active-projects";

export const useLoading = () => {
  const { isFetched: isFetchedChainData } = useGetChainInfo();
  const { isFetched: isFetchedTokenData } = useGetTokens(true);
  const { isFetched: isFetchedTokenPrices } = useGetAllTokenPrices();
  const { isFetched: isFetchedDashboardVolume } = useGetDashboardVolume({
    enabled: false,
  });
  const { isFetched: isFetchedLaunchpadProjectList } = useGetLaunchpadActiveProjects({ enabled: false });

  const isLoading = false;
  const isLoadingChainData = !isFetchedChainData;
  const isLoadingTokens = !isFetchedTokenData || !isFetchedTokenPrices;
  const isLoadingTrendingTokens = isLoadingTokens || isLoadingChainData;
  const isLoadingDashboardStats = !isFetchedDashboardVolume;
  const isLoadingLaunchpadProjectList = !isFetchedLaunchpadProjectList;

  return {
    /** @deprecated Always `false`. Use a specific loading flag or query loading state instead. */
    isLoading,
    isLoadingTokens,
    isLoadingTrendingTokens,
    isLoadingChainData,
    isLoadingDashboardStats,
    isLoadingLaunchpadProjectList,
  };
};
