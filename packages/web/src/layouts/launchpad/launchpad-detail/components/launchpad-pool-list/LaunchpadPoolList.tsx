import React from "react";

import { ProjectRewardInfoModel } from "../../LaunchpadDetail";
import { LaunchpadPoolModel } from "@models/launchpad";
import { getTierNumber } from "@utils/launchpad-get-tier-number";

import { LaunchpadPoolListWrapper } from "./LaunchpadPoolList.styles";
import LaunchpadPoolListCard from "./launchpad-pool-list-card/LaunchpadPoolListCard";
import { LaunchpadPoolListSkeletonCard } from "./launchpad-pool-list-card/LaunchpadPoolListSkeletonCard";

interface LaunchpadPoolListProps {
  pools: LaunchpadPoolModel[];
  selectedPoolId: number | null;
  rewardInfo: ProjectRewardInfoModel;
  isLoading: boolean;

  selectProjectPool: (poolId: number) => void;
}

const LaunchpadPoolList: React.FC<LaunchpadPoolListProps> = ({
  pools,
  selectedPoolId,
  rewardInfo,
  isLoading,
  selectProjectPool,
}) => {
  const sortedPools = React.useMemo(() => {
    return [...pools].sort((a, b) => getTierNumber(b.poolTier) - getTierNumber(a.poolTier));
  }, [pools]);

  return (
    <LaunchpadPoolListWrapper>
      {isLoading &&
        Array.from({ length: 3 }).map((_, idx) => {
          return <LaunchpadPoolListSkeletonCard key={idx} idx={idx} />;
        })}
      {!isLoading &&
        sortedPools.length > 0 &&
        sortedPools.map((pool, idx) => (
          <LaunchpadPoolListCard
            key={pool.id}
            idx={idx + 1}
            rewardInfo={rewardInfo}
            data={pool}
            isSelected={pool.id === selectedPoolId}
            selectProjectPool={selectProjectPool}
          />
        ))}
    </LaunchpadPoolListWrapper>
  );
};

export default LaunchpadPoolList;
