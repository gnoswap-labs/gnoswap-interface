import { useQuery, UseQueryOptions } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback } from "react";

import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { LaunchpadParticipationModel } from "@models/launchpad";
import { TokenModel } from "@models/token/token-model";
import { useGetTokens } from "@query/token";
import { WalletState } from "@states/index";
import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 60_000;

export const useGetLaunchpadParticipationInfos = (
  projectID: string,
  address: string,
  options?: UseQueryOptions<LaunchpadParticipationModel[], Error>,
) => {
  const { launchpadRepository } = useGnoswapContext();
  // Read the chain straight from the wallet atom; useWallet() would also mount its balance query.
  const account = useAtomValue(WalletState.account);
  const chainId = account?.chainId ?? DEFAULT_CHAIN_ID;
  const { data: tokenData } = useGetTokens(true);
  const tokens = tokenData?.tokens;

  // Reward tokens are attached on read, so a token list update neither refetches nor resets the deposits.
  const attachRewardTokens = useCallback(
    (participationInfos: LaunchpadParticipationModel[]) => {
      const tokenMap = (tokens ?? []).reduce<{ [key in string]: TokenModel }>((tokenByPath, current) => {
        tokenByPath[current.path] = current;
        return tokenByPath;
      }, {});

      return participationInfos.map(participationInfo => ({
        ...participationInfo,
        rewardToken: tokenMap[participationInfo.rewardTokenPath] || null,
      }));
    },
    [tokens],
  );

  // Keyed by chain, project and account without keepPreviousData, so another account's or project's
  // deposits are never served while the current participation is loading or failing.
  return useQuery<LaunchpadParticipationModel[], Error>({
    queryKey: [QUERY_KEY.launchpadParticipationInfos, chainId, projectID, address],
    queryFn: () =>
      launchpadRepository
        .getLaunchpadParticipationInfos(projectID, address)
        .then(response => response.participationInfos),
    select: attachRewardTokens,
    refetchInterval: REFETCH_INTERVAL,
    refetchOnMount: true,
    refetchOnReconnect: true,
    keepPreviousData: false,
    ...options,
  });
};
