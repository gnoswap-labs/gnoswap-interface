import React, { useCallback, useEffect, useMemo, useState } from "react";

import { StakingPeriodType } from "@constants/option.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { usePoolDetailRoute } from "@hooks/pool/ui/use-pool-detail-route";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import {
  useGetPoolDetailByPath,
  useGetPoolStakingListByPoolPath,
  useGetPoolStakingSummaryByPoolPath,
} from "@query/pools";
import { formatRate } from "@utils/new-number-utils";
import { getStakingPeriodType } from "@utils/stake-position-utils";

import Staking from "../../components/staking/Staking";
import { PoolConverter } from "@services/converters/pool";

interface StakingContainerProps {
  hasPoolStaking: boolean;
  onOpenVideoGuide: (type: "STAKING") => void;
}

const StakingContainer: React.FC<StakingContainerProps> = ({ hasPoolStaking, onOpenVideoGuide }) => {
  const { breakpoint } = useWindowSize();
  const [mobile, setMobile] = useState(false);
  const { connected: connectedWallet, isSwitchNetwork, account } = useWallet();
  const [type, setType] = useState(3);
  const router = useCustomRouter();
  const { poolPath, address } = usePoolDetailRoute();

  const {
    positions: allPositions,
    rawPositions,
    loading: isLoadingPosition,
    isError: isPositionError,
    isPoolMissing,
    hasPositionData,
    refetch: refetchPositions,
  } = usePositionData({
    address,
    poolPath,
    withClosed: false,
    fetchAll: true,
    queryOption: {
      enabled: !!poolPath,
    },
  });

  const { data: poolStakings = [] } = useGetPoolStakingListByPoolPath(poolPath || "", {
    enabled: !!poolPath,
  });

  const { data: stakingSummary = null, isInitialLoading: isLoadingStakingSummary } = useGetPoolStakingSummaryByPoolPath(
    poolPath || "",
    {
      enabled: !!poolPath,
    },
  );

  const convertedPoolStakings = useMemo(() => {
    return PoolConverter.convertPoolStakingModel(poolStakings);
  }, [poolStakings]);

  const { getGnotPath } = useGnotToGnot();

  const { data = null } = useGetPoolDetailByPath(poolPath as string, {
    enabled: !!poolPath,
  });
  const stakedPositions = useMemo(() => allPositions.filter(item => item.staked), [allPositions]);
  const hasStakedPositions = rawPositions.some(position => position.staked);
  const hasPositionError = isPositionError || isPoolMissing;
  const positionsUnavailable = hasPositionError && (!hasPositionData || allPositions.length < rawPositions.length);
  const pool = useMemo(() => {
    if (!data) return null;
    return {
      ...data,
      tokenA: {
        ...data.tokenA,
        path: getGnotPath(data.tokenA).path,
        name: getGnotPath(data.tokenA).name,
        symbol: getGnotPath(data.tokenA).symbol,
        displaySymbol: getGnotPath(data.tokenA).displaySymbol,
        logoURI: getGnotPath(data.tokenA).logoURI,
      },
      tokenB: {
        ...data.tokenB,
        path: getGnotPath(data.tokenB).path,
        name: getGnotPath(data.tokenB).name,
        symbol: getGnotPath(data.tokenB).symbol,
        displaySymbol: getGnotPath(data.tokenB).displaySymbol,
        logoURI: getGnotPath(data.tokenB).logoURI,
      },
    };
  }, [data, getGnotPath]);

  const handleResize = () => {
    if (typeof window !== "undefined") {
      const windowInnerWidth = window.innerWidth;
      // FIXME: Manage with meaningful static variables
      const isMobile = windowInnerWidth < 931;
      setMobile(isMobile);
    }
  };

  const isDisabledButton = useMemo(() => {
    return isSwitchNetwork || !connectedWallet || !hasStakedPositions;
  }, [isSwitchNetwork, connectedWallet, hasStakedPositions]);

  const totalApr = useMemo(() => {
    return formatRate(pool?.stakingApr, { decimals: 0 });
  }, [pool?.stakingApr]);

  const handleClickStakeRedirect = useCallback(() => {
    router.movePageWithPoolPath("POOL_STAKE", poolPath || "");
  }, [router, poolPath]);

  const handleClickUnStakeRedirect = useCallback(() => {
    router.movePageWithPoolPath("POOL_UNSTAKE", poolPath || "");
  }, [router, poolPath]);

  useEffect(() => {
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  const stakingPositionMap = useMemo(() => {
    return stakedPositions.reduce<{
      [key in StakingPeriodType]: PoolPositionModel[];
    }>(
      (accum, current) => {
        accum[getStakingPeriodType(current.stakedAt)].push(current);
        return accum;
      },
      {
        "5D": [],
        "15D": [],
        "45D": [],
        MAX: [],
      },
    );
  }, [stakedPositions]);

  useEffect(() => {
    if (allPositions.length === 0) {
      setType(0);
      return;
    }
    if (stakedPositions.length === 0) {
      setType(1);
      return;
    }
    if (stakingPositionMap["MAX"].length === 0) {
      setType(2);
      return;
    }

    if (stakingPositionMap["MAX"].length !== 0) {
      setType(3);
      return;
    }
    setType(0);
  }, [allPositions.length, stakedPositions.length, stakingPositionMap]);

  return (
    <Staking
      pool={pool}
      totalApr={totalApr}
      stakedPosition={stakedPositions}
      hasStakedPositions={hasStakedPositions}
      hasPositionError={hasPositionError}
      positionsUnavailable={positionsUnavailable}
      onRetryPositions={() => void refetchPositions(true)}
      poolStakings={convertedPoolStakings}
      stakingSummary={stakingSummary}
      stakingSummaryLoading={isLoadingStakingSummary}
      breakpoint={breakpoint}
      mobile={mobile}
      isDisabledButton={isDisabledButton}
      type={type}
      handleClickStakeRedirect={handleClickStakeRedirect}
      handleClickUnStakeRedirect={handleClickUnStakeRedirect}
      loading={isLoadingPosition}
      isOtherPosition={!!((address && account?.address && address !== account?.address) || !account?.address)}
      hasPoolStaking={hasPoolStaking}
      onOpenVideoGuide={onOpenVideoGuide}
    />
  );
};

export default StakingContainer;
