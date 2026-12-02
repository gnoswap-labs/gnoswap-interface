import { useQuery, UseQueryOptions } from "@tanstack/react-query";
import { useAtomValue } from "jotai";

import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { LaunchpadProjectDetailsInfo } from "@repositories/launchpad/model";
import { WalletState } from "@states/index";
import { QUERY_KEY } from "../query-keys";
import { LaunchpadError } from "@common/errors/launchpad";

const REFETCH_INTERVAL = 60_000;

export const useGetLaunchpadProjectDetails = (
  projectID: string | null,
  options?: UseQueryOptions<LaunchpadProjectDetailsInfo["project"], Error>,
) => {
  const { launchpadRepository } = useGnoswapContext();
  // Read the chain straight from the wallet atom; useWallet() would also mount its balance query.
  const account = useAtomValue(WalletState.account);
  const chainId = account?.chainId ?? DEFAULT_CHAIN_ID;

  // Keyed by chain and project without keepPreviousData, so another project's pools and conditions
  // are never served while the current project's details are loading or failing.
  return useQuery<LaunchpadProjectDetailsInfo["project"], Error>({
    queryKey: [QUERY_KEY.launchpadProjectDetails, chainId, projectID],
    queryFn: () => {
      if (!projectID) {
        throw new LaunchpadError("NOT_FOUND_PROJECT");
      }
      return launchpadRepository.getLaunchpadProjectDetails(projectID).then(data => data.project);
    },
    refetchInterval: REFETCH_INTERVAL,
    refetchOnMount: true,
    refetchOnReconnect: true,
    keepPreviousData: false,
    ...options,
  });
};
