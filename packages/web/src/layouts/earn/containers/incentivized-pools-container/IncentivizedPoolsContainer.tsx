import React from "react";

import { useGetPoolPage } from "@query/pools/use-get-pool-page";

import EarnIncentivizedPools from "../../components/earn-incentivized-pools/EarnIncentivizedPools";

interface IncentivizedPoolsContainerProps {
  cardList: React.ReactNode;
  isOtherPosition: boolean;
}

const IncentivizedPoolsContainer: React.FC<IncentivizedPoolsContainerProps> = ({ cardList, isOtherPosition }) => {
  const { data } = useGetPoolPage(
    { page: 1, limit: 1, sortBy: "apr", sortDir: "desc" },
    { enabled: isOtherPosition },
  );
  const topPool = data?.items[0];
  const highestAprInfo = { apr: Number(topPool?.totalApr) || 0, path: topPool?.poolPath || "" };

  return (
    <EarnIncentivizedPools isOtherPosition={isOtherPosition} cardList={cardList} highestAprInfo={highestAprInfo} />
  );
};

export default IncentivizedPoolsContainer;
