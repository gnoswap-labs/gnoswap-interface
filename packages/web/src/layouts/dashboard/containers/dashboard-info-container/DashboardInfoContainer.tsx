import BigNumber from "bignumber.js";
import React, { useMemo } from "react";

import { useLoading } from "@hooks/common/use-loading";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGetDashboardGovernanceOverview, useGetDashboardToken } from "@query/dashboard";
import { formatOtherPrice, formatPrice } from "@utils/new-number-utils";
import { SupplyOverviewInfo } from "@layouts/dashboard/components/dashboard-info/dashboard-overview/supply-overview/SupplyOverview";
import { ExploreDashboardConverter } from "@services/converters/explore-dashboard";

import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { numberToFormat } from "@utils/string-utils";
import DashboardInfo from "../../components/dashboard-info/DashboardInfo";

const formatDashboardPrice = (price?: string, unit?: string) => {
  if (!price || BigNumber(price).isNaN()) return "-";

  return `${BigNumber(price).toFormat(0)} ${unit ? " " + unit : ""}`;
};

const DashboardInfoContainer: React.FC = () => {
  const { breakpoint } = useWindowSize();
  const { isLoading: isLoadingCommon } = useLoading();
  const { data: dashboardTokenData, isFetched: isFetchedDashboardToken } = useGetDashboardToken();

  const { data: governanceOverview = null, isFetched: isFetchedGovernanceOverview } =
    useGetDashboardGovernanceOverview();

  const convertedDashboardTokenData = React.useMemo(() => {
    return ExploreDashboardConverter.convertDashboardToken(dashboardTokenData);
  }, [dashboardTokenData]);

  const convertedGovernanceOverview = React.useMemo(() => {
    return ExploreDashboardConverter.convertGovernanceOverview(governanceOverview);
  }, [governanceOverview]);

  const isLoading = useMemo(() => {
    if (isLoadingCommon) {
      return true;
    }

    return !isFetchedDashboardToken || !isFetchedGovernanceOverview;
  }, [isFetchedDashboardToken, isFetchedGovernanceOverview, isLoadingCommon]);

  const progressBar = useMemo(() => {
    if (!convertedDashboardTokenData) return "0%";
    const circSupply = BigNumber(convertedDashboardTokenData.gnsCirculatingSupply);
    const totalSupply = BigNumber(convertedDashboardTokenData.gnsMaxSupply);
    if (totalSupply.isZero()) return "0%";
    const percent = BigNumber.minimum(circSupply.dividedBy(totalSupply).multipliedBy(100), 100);
    return `${percent.toFixed()}%`;
  }, [convertedDashboardTokenData]);
  const stakingRatio = useMemo(() => {
    if (!convertedDashboardTokenData) return "-";
    const circSupply = BigNumber(convertedDashboardTokenData.gnsCirculatingSupply);
    const totalStaked = BigNumber(convertedDashboardTokenData.gnsTotalStaked);

    if (totalStaked.isZero() || circSupply.isZero()) return "0%";
    if (totalStaked.multipliedBy(100).lt(circSupply.multipliedBy("0.01"))) return "<0.01%";
    const ratio = totalStaked.multipliedBy(100).dividedBy(circSupply);
    return `${ratio.toFixed(3)}%`;
  }, [convertedDashboardTokenData]);

  const supplyOverviewInfo: SupplyOverviewInfo = useMemo(() => {
    const DISTRIBUTION_RATIOS = {
      LIQUIDITY_STAKING: "0.75", // 75%
      DEV_OPS: "0.2", // 20%
      COMMUNITY: "0.05", // 5%
    };

    const circulatingSupply = convertedDashboardTokenData.gnsCirculatingSupply;
    const totalSupply = convertedDashboardTokenData.gnsMaxSupply;
    const totalStaked = BigNumber(convertedDashboardTokenData.gnsTotalStaked);
    const dailyBlockEmissions = BigNumber(convertedDashboardTokenData.gnsDailyBlockEmissions);

    const emissionDistribution = {
      liquidityStaking: dailyBlockEmissions.multipliedBy(DISTRIBUTION_RATIOS.LIQUIDITY_STAKING),
      devOps: dailyBlockEmissions.multipliedBy(DISTRIBUTION_RATIOS.DEV_OPS),
      community: dailyBlockEmissions.multipliedBy(DISTRIBUTION_RATIOS.COMMUNITY),
    };

    const formatWithSymbol = (value: BigNumber, useKMB = true): string => {
      return formatOtherPrice(value, { isKMB: useKMB, usd: false }) + ` ${GNS_TOKEN.symbol}`;
    };

    return {
      circulatingSupply: formatDashboardPrice(String(circulatingSupply), GNS_TOKEN.symbol),
      dailyBlockEmissions: formatWithSymbol(dailyBlockEmissions, false),
      totalSupply: formatDashboardPrice(String(totalSupply), GNS_TOKEN.symbol),
      totalStaked: formatWithSymbol(totalStaked, false),
      progressBar: progressBar,
      stakingRatio: stakingRatio,
      dailyBlockEmissionsInfo: {
        liquidityStaking: formatOtherPrice(emissionDistribution.liquidityStaking.integerValue(BigNumber.ROUND_FLOOR), {
          isKMB: false,
          usd: false,
        }),
        devOps: formatOtherPrice(emissionDistribution.devOps.integerValue(BigNumber.ROUND_FLOOR), {
          isKMB: false,
          usd: false,
        }),
        community: formatOtherPrice(emissionDistribution.community.integerValue(BigNumber.ROUND_FLOOR), {
          isKMB: false,
          usd: false,
        }),
      },
    };
  }, [convertedDashboardTokenData, progressBar, stakingRatio]);

  const governanceOverviewInfo = useMemo(() => {
    if (!convertedGovernanceOverview) {
      return null;
    }

    return {
      totalDelegated: `${
        convertedGovernanceOverview.xgnsTotalSupply === null
          ? "-"
          : BigNumber(convertedGovernanceOverview.xgnsTotalSupply).toFormat(0)
      } ${XGNS_TOKEN.symbol}`,
      holders: `${numberToFormat(convertedGovernanceOverview.holders)}`,
      passedCount: `${numberToFormat(convertedGovernanceOverview.passedCount)}`,
      activeCount: `${numberToFormat(convertedGovernanceOverview.activeCount)} `,
      communityPool: `${formatOtherPrice(convertedGovernanceOverview.communityPool, {
        isKMB: false,
      })}`,
    };
  }, [convertedGovernanceOverview]);

  return (
    <DashboardInfo
      dashboardTokenInfo={{
        gnosAmount: formatPrice(dashboardTokenData?.gnsPrice, {
          isKMB: false,
        }),
        gnotAmount: formatPrice(dashboardTokenData?.gnotPrice ?? "0", {
          isKMB: false,
        }),
      }}
      supplyOverviewInfo={supplyOverviewInfo}
      governanceOverviewInfo={governanceOverviewInfo}
      breakpoint={breakpoint}
      loading={isLoading}
    />
  );
};

export default DashboardInfoContainer;
