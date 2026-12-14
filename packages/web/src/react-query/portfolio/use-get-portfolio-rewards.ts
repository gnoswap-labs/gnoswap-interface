import { useQuery, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useMemo } from "react";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import {
  PortfolioRewardBucketModel,
  PortfolioRewardsModel,
  PortfolioRewardSectionModel,
  PortfolioRewardSectionType,
} from "@models/portfolio/portfolio-rewards-model";
import { PortfolioRepository } from "@repositories/portfolio/portfolio-repository";

import { QUERY_KEY } from "../query-keys";

const REFETCH_INTERVAL = 60_000;
type RewardQuery = UseQueryResult<PortfolioRewardsModel | null, Error>;
type RewardOptions = UseQueryOptions<PortfolioRewardsModel | null, Error>;

const useRewardSection = (
  repository: PortfolioRepository,
  key: QUERY_KEY,
  chainId: string,
  address: string,
  section: PortfolioRewardSectionType,
  poolPath: string,
  availNetwork: boolean,
  options?: RewardOptions,
): RewardQuery =>
  useQuery<PortfolioRewardsModel | null, Error>({
    refetchInterval: REFETCH_INTERVAL,
    refetchOnMount: true,
    refetchOnReconnect: true,
    ...options,
    // Keep both existing prefixes so portfolio and LP claim invalidations cover every section.
    queryKey: key === QUERY_KEY.positionRewards
      ? [key, chainId, address, poolPath, section, availNetwork]
      : [key, chainId, address, section, poolPath, availNetwork],
    queryFn: () => {
      if (!availNetwork || !address) return Promise.resolve(null);
      return repository.getRewardsBySection(address, section, poolPath || undefined);
    },
    enabled: availNetwork && !!address && options?.enabled !== false,
    keepPreviousData: false,
  });

const combineBucket = (sections: PortfolioRewardSectionModel[], incomplete: boolean): PortfolioRewardBucketModel => {
  let value = new BigNumber(0);
  let known = false;
  let missing = incomplete;
  let unknown = false;
  for (const section of sections) {
    // An empty section has a complete zero, but is not a priced contribution.
    if (
      section.tokens.length === 0 &&
      section.usdCoverage === "COMPLETE" &&
      section.usdValue !== null &&
      (section.usdValue === "0" || new BigNumber(section.usdValue).isZero())
    ) continue;
    if (section.usdValue !== null) {
      value = value.plus(section.usdValue);
      known = true;
    }
    missing ||= section.usdCoverage === "NONE" || section.usdCoverage === "PARTIAL";
    unknown ||= section.usdCoverage === "UNKNOWN";
  }
  if (!known && missing) return { usdValue: null, usdCoverage: "NONE", sections };
  return {
    usdValue: value.toFixed(),
    usdCoverage: missing ? "PARTIAL" : unknown ? "UNKNOWN" : "COMPLETE",
    sections,
  };
};

const combineRewards = (
  available: boolean,
  results: (PortfolioRewardsModel | null | undefined)[],
): PortfolioRewardsModel | null | undefined => {
  if (!available) return null;
  const loaded = results.filter((result): result is PortfolioRewardsModel => !!result);
  if (!loaded.length) return undefined;
  const incomplete = loaded.length !== results.length;
  return {
    claimable: combineBucket(loaded.flatMap(result => result.claimable.sections), incomplete),
    claimed: combineBucket(loaded.flatMap(result => result.claimed.sections), incomplete),
    claimTargets: loaded.flatMap(result => result.claimTargets),
  };
};

const rewardStatus = (queries: RewardQuery[], available: boolean, enabled: boolean) => {
  const complete = available && queries.every(query => query.isSuccess && !!query.data);
  return {
    complete,
    isSuccess: complete,
    isError: available && queries.some(query => query.isError),
    isLoading: enabled && queries.some(query => query.isLoading),
    isInitialLoading: enabled && queries.some(query => query.isInitialLoading),
    isFetching: enabled && queries.some(query => query.isFetching),
    error: queries.find(query => query.isError)?.error ?? null,
    refetch: () => Promise.all(queries.map(query => query.refetch())),
  };
};

/** Independent wallet reward domains; errored sections are omitted from the merged model. */
export const useGetPortfolioRewards = (options?: RewardOptions) => {
  const { portfolioRepository } = useGnoswapContext();
  const { account, currentChainId, availNetwork } = useWallet();
  const address = account?.address ?? "";
  const available = availNetwork && !!address;
  const fee = useRewardSection(portfolioRepository, QUERY_KEY.portfolioRewards, currentChainId, address, "SWAP_FEES", "", availNetwork, options);
  const staking = useRewardSection(portfolioRepository, QUERY_KEY.portfolioRewards, currentChainId, address, "POSITION_STAKING_REWARDS", "", availNetwork, options);
  const governance = useRewardSection(portfolioRepository, QUERY_KEY.portfolioRewards, currentChainId, address, "GNS_DELEGATION_REWARDS", "", availNetwork, options);
  const launchpad = useRewardSection(portfolioRepository, QUERY_KEY.portfolioRewards, currentChainId, address, "LAUNCHPAD_REWARDS", "", availNetwork, options);
  const feeData = fee.isSuccess ? fee.data : undefined;
  const stakingData = staking.isSuccess ? staking.data : undefined;
  const governanceData = governance.isSuccess ? governance.data : undefined;
  const launchpadData = launchpad.isSuccess ? launchpad.data : undefined;
  const data = useMemo(
    () => combineRewards(available, [feeData, stakingData, governanceData, launchpadData]),
    [available, feeData, stakingData, governanceData, launchpadData],
  );

  return {
    data,
    sections: {
      SWAP_FEES: fee,
      POSITION_STAKING_REWARDS: staking,
      GNS_DELEGATION_REWARDS: governance,
      LAUNCHPAD_REWARDS: launchpad,
    },
    ...rewardStatus([fee, staking, governance, launchpad], available, available && options?.enabled !== false),
  };
};

interface PositionRewardSectionsProps {
  address?: string;
  poolPath?: string;
}

/** The same LP domain queries, scoped to an address and optionally a single pool. */
export const useGetPositionRewardSections = (props?: PositionRewardSectionsProps, options?: RewardOptions) => {
  const { portfolioRepository } = useGnoswapContext();
  const { account, currentChainId, availNetwork } = useWallet();
  const address = props?.address ?? account?.address ?? "";
  const poolPath = props?.poolPath ?? "";
  const available = availNetwork && !!address;
  const fee = useRewardSection(portfolioRepository, QUERY_KEY.positionRewards, currentChainId, address, "SWAP_FEES", poolPath, availNetwork, options);
  const staking = useRewardSection(portfolioRepository, QUERY_KEY.positionRewards, currentChainId, address, "POSITION_STAKING_REWARDS", poolPath, availNetwork, options);
  const feeData = fee.isSuccess ? fee.data : undefined;
  const stakingData = staking.isSuccess ? staking.data : undefined;
  const data = useMemo(
    () => combineRewards(available, [feeData, stakingData]),
    [available, feeData, stakingData],
  );

  return {
    data,
    sections: { SWAP_FEES: fee, POSITION_STAKING_REWARDS: staking },
    ...rewardStatus([fee, staking], available, available && options?.enabled !== false),
  };
};
