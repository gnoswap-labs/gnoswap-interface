import React from "react";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";

import useCustomRouter from "@hooks/common/use-custom-router";
import { useGetLaunchpadProjectDetails } from "@query/launchpad/use-get-launchpad-project-details";
import { useGetLaunchpadParticipationInfos } from "@query/launchpad/use-get-launchpad-participation-infos";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { LAUNCHPAD_STATUS, LaunchpadProjectDetailsModel } from "@models/launchpad";
import { LaunchpadState } from "@states/index";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { getTierNumber } from "@utils/launchpad-get-tier-number";
import { isLaunchpadPoolDepositable } from "@utils/launchpad-get-claimable";

import LaunchpadDetailLayout from "./LaunchpadDetailLayout";
import HeaderContainer from "@containers/header-container/HeaderContainer";
import BreadcrumbsContainer, { BreadcrumbTypes } from "@containers/breadcrumbs-container/BreadcrumbsContainer";
import LaunchpadDetailContentsHeaderContainer from "./containers/launchpad-detail-contents-header-container/LaunchpadDetailContentsHeaderContainer";
import LaunchpadPoolListContainer from "./containers/launchpad-pool-list-container/LaunchpadPoolListContainer";
import LaunchpadProjectSummaryContainer from "./containers/launchpad-project-summary-container/LaunchpadProjectSummaryContainer";
import LaunchpadAboutProjectContainer from "./containers/launchpad-about-project-container/LaunchpadAboutProjectContainer";
import LaunchpadParticipateContainer from "./containers/launchpad-participate-container/LaunchpadParticipateContainer";
import LaunchpadMyParticipationContainer from "./containers/launchpad-my-participation-container/LaunchpadMyParticipationContainer";
import LaunchpadDetailClickHereContainer from "./containers/launchpad-detail-click-here-container/LaunchpadDetailClickHereContainer";
import Footer from "@components/common/footer/Footer";
import { useWindowSize } from "@hooks/common/use-window-size";
import { PAGE_PATH } from "@constants/page.constant";
import { useAddress } from "@hooks/common/use-address";

export interface ProjectSummaryDataModel {
  totalAllocation: number;
  totalParticipants: number;
  totalDeposited: number;
  totalDistributed: number;
}
type InputObject = {
  [K in keyof LaunchpadProjectDetailsModel]: LaunchpadProjectDetailsModel[K];
};

interface OutputObject {
  [key: string]: string;
}

export interface ProjectLinksObject {
  [key: string]: string;
}

export interface ProjectDescriptionDataModel {
  name: string;
  description: string;
  descriptionDetails: string;
  realmPath: string;
  links: ProjectLinksObject;
}

export interface ProjectRewardInfoModel {
  rewardTokenPath: string;
  rewardTokenDecimals: number;
  rewardTokenSymbol: string;
  rewardTokenLogoURL: string;
}

interface LaunchpadPoolSelection {
  scope: string;
  poolId: number;
}

const URL_SUFFIX = "Url";

function transformUrls(input: InputObject): OutputObject {
  const output: OutputObject = {};

  for (const [key, value] of Object.entries(input)) {
    if (key.endsWith(URL_SUFFIX) && typeof value === "string") {
      const newKey = key.slice(0, -URL_SUFFIX.length);
      output[newKey] = value.trim();
    }
  }

  return output;
}

const LaunchpadDetail: React.FC = () => {
  const { t } = useTranslation();
  const { connected } = useAddress();

  const [poolSelection, setPoolSelection] = React.useState<LaunchpadPoolSelection | null>(null);
  const [, setDepositConditions] = useAtom(LaunchpadState.depositConditions);
  const { updateBalances, refetchGrc20Balances } = useTokenData(true);

  const { breakpoint } = useWindowSize();
  const router = useCustomRouter();
  const projectPath = router.getProjectPath();
  const { account, currentChainId } = useWallet();
  const address = account?.address ?? "";

  // What this page shows and submits belongs to one chain and project, and deposits also to one account.
  // Sections holding inputs or confirmations are keyed by that scope, so none of them outlives it.
  const projectScope = JSON.stringify([currentChainId, projectPath]);
  const participationScope = JSON.stringify([currentChainId, projectPath, address]);

  const {
    data: projectDetailData,
    refetch: projectDetailRefetch,
    isLoading: isLoadingProjectDetail,
    isFetching: isFetchingProjectDetail,
  } = useGetLaunchpadProjectDetails(projectPath);

  const breadcrumbsSteps = React.useMemo(() => {
    const title = breakpoint === "mobile" ? "..." : t("Launchpad:launchpad");
    return [
      {
        title: title,
        path: PAGE_PATH.LAUNCHPAD,
        options: {
          type: "LAUNCHPAD" as BreadcrumbTypes,
        },
      },
      {
        title: `${projectDetailData?.name}` || "-",
        path: "",
      },
    ];
  }, [projectDetailData?.name, t, breakpoint]);

  /**
   * @dev Launchpad Detail Contents-header section data
   */
  const projectStartTime = projectDetailData?.pools[0]?.startTime;
  const projectEndTime = projectDetailData?.pools[2]?.endTime;

  const contentsHeaderData = {
    name: projectDetailData?.name || "-",
    projectStatus: projectDetailData?.status || null,
    startTime: projectStartTime,
    endTime: projectEndTime,
  };

  /**
   * @dev Launchpad Project Summary section data
   */
  const projectSummaryData: ProjectSummaryDataModel = projectDetailData?.pools?.reduce(
    (acc, project) => {
      acc.totalAllocation += project.allocation;
      acc.totalParticipants += project.participant;
      acc.totalDeposited += project.depositAmount;
      acc.totalDistributed += project.distributedAmount;
      return acc;
    },
    {
      totalAllocation: 0,
      totalParticipants: 0,
      totalDeposited: 0,
      totalDistributed: 0,
    },
  ) || {
    totalAllocation: 0,
    totalParticipants: 0,
    totalDeposited: 0,
    totalDistributed: 0,
  };

  /**
   * @dev Launchpad Project Description(about) section data
   */
  const linksInfo = React.useMemo<ProjectLinksObject>(
    () => (projectDetailData ? transformUrls(projectDetailData) : {}),
    [projectDetailData],
  );

  const projectDescriptionData: ProjectDescriptionDataModel = {
    name: projectDetailData?.name || "-",
    description: projectDetailData?.description || "-",
    descriptionDetails: projectDetailData?.descriptionDetails || "-",
    realmPath: projectPath || "-",
    links: linksInfo,
  };

  /**
   * @dev Launchpad Participate section data
   */
  const selectProjectPool = React.useCallback(
    (poolId: number) => {
      setPoolSelection({ scope: projectScope, poolId });
    },
    [projectScope],
  );

  const projectPools = projectDetailData?.pools;
  const projectStatus = projectDetailData?.status;
  const currentSelectProjectPoolInfo = React.useMemo(() => {
    const pools = projectPools ?? [];
    // A pick only counts in the chain and project it was made in, and only while that pool is still listed.
    const selectedPool =
      poolSelection?.scope === projectScope ? pools.find(pool => pool.id === poolSelection.poolId) : undefined;

    if (selectedPool || projectStatus === LAUNCHPAD_STATUS.ENDED) {
      return selectedPool;
    }

    // Otherwise suggest this project's longest tier that still takes deposits.
    return [...pools]
      .sort((a, b) => getTierNumber(b.poolTier) - getTierNumber(a.poolTier))
      .find(isLaunchpadPoolDepositable);
  }, [poolSelection, projectScope, projectPools, projectStatus]);

  const projectRewardInfo: ProjectRewardInfoModel = React.useMemo(() => {
    const initProjectRewardInfo = {
      rewardTokenPath: "",
      rewardTokenDecimals: 0,
      rewardTokenSymbol: "",
      rewardTokenLogoURL: "",
    };

    if (!projectDetailData) return initProjectRewardInfo;

    return {
      rewardTokenPath: projectDetailData.rewardTokenPath ?? initProjectRewardInfo.rewardTokenPath,
      rewardTokenDecimals: projectDetailData.rewardTokenDecimals ?? initProjectRewardInfo.rewardTokenDecimals,
      rewardTokenSymbol: projectDetailData.rewardTokenSymbol ?? initProjectRewardInfo.rewardTokenSymbol,
      rewardTokenLogoURL: projectDetailData.rewardTokenLogoURL ?? initProjectRewardInfo.rewardTokenLogoURL,
    };
  }, [projectDetailData]);

  /**
   * @dev Launchpad My Participation section data
   */
  const isMyParticipationEnabled = !!projectPath && !!address;
  const {
    data: myParticipationData,
    refetch: myParticipationRefetch,
    isFetching: isFetchingMyParticipation,
  } = useGetLaunchpadParticipationInfos(projectPath ?? "", address, { enabled: isMyParticipationEnabled });
  // Deposits are listed and claimable only once this account's participation and this project's reward
  // decimals have both loaded; neither query hands over another account's or project's data meanwhile, and a
  // failed details request resolves to an empty project without an ID or reward decimals.
  const isMyParticipationReady = !!projectDetailData?.projectID && !!myParticipationData;
  // A request still running for missing data, including a retry, keeps the skeleton; once the requests have
  // settled without that data, the section is unavailable rather than loading forever.
  const isLoadingMyParticipation =
    !isMyParticipationReady &&
    ((!projectDetailData?.projectID && isFetchingProjectDetail) || (!myParticipationData && isFetchingMyParticipation));
  const isUnavailableMyParticipation = !isMyParticipationReady && !isLoadingMyParticipation;

  /**
   * @dev Refetchs
   */
  const refetchProjectDetail = async () => {
    await projectDetailRefetch();
    await myParticipationRefetch();
    await refetchGrc20Balances();
    await updateBalances();
  };
  const refetchClaimAll = async () => {
    await projectDetailRefetch();
    await myParticipationRefetch();
    await refetchGrc20Balances();
    await updateBalances();
  };
  // Retries only what this scope is missing, so a loaded project is not reloaded behind its skeleton.
  const retryMyParticipation = async () => {
    await Promise.all([
      projectDetailData?.projectID ? undefined : projectDetailRefetch(),
      myParticipationData || !isMyParticipationEnabled ? undefined : myParticipationRefetch(),
    ]);
  };

  // Only this project's conditions may gate a deposit, so the previous project's are dropped while it loads.
  const projectConditions = projectDetailData?.conditions;
  React.useEffect(() => {
    setDepositConditions(projectConditions ?? []);
  }, [projectConditions, setDepositConditions]);

  return (
    <LaunchpadDetailLayout
      breakpoint={breakpoint}
      header={<HeaderContainer />}
      breadcrumbs={
        <BreadcrumbsContainer listBreadcrumb={breadcrumbsSteps} isLoading={isLoadingProjectDetail} w="102px" />
      }
      contentsHeader={
        <LaunchpadDetailContentsHeaderContainer
          data={contentsHeaderData}
          rewardInfo={projectRewardInfo}
          isLoading={isLoadingProjectDetail}
        />
      }
      poolList={
        <LaunchpadPoolListContainer
          pools={projectDetailData?.pools || []}
          selectedPoolId={currentSelectProjectPoolInfo?.id ?? null}
          selectProjectPool={selectProjectPool}
          rewardInfo={projectRewardInfo}
          isLoading={isLoadingProjectDetail}
        />
      }
      projectSummary={
        <LaunchpadProjectSummaryContainer
          tokenSymbol={projectDetailData?.rewardTokenSymbol || "-"}
          rewardInfo={projectRewardInfo}
          data={projectSummaryData}
          isLoading={isLoadingProjectDetail}
        />
      }
      aboutProject={<LaunchpadAboutProjectContainer data={projectDescriptionData} isLoading={isLoadingProjectDetail} />}
      participate={
        <LaunchpadParticipateContainer
          key={participationScope}
          connected={connected}
          poolInfo={currentSelectProjectPoolInfo}
          rewardInfo={projectRewardInfo}
          refetch={refetchProjectDetail}
          status={projectDetailData?.status || ""}
          isLoading={isLoadingProjectDetail}
        />
      }
      myParticipation={
        <LaunchpadMyParticipationContainer
          key={participationScope}
          poolInfos={projectDetailData?.pools || []}
          data={myParticipationData || []}
          refetch={refetchClaimAll}
          rewardInfo={projectRewardInfo}
          isLoading={isLoadingMyParticipation}
          isUnavailable={isUnavailableMyParticipation}
          onRetry={retryMyParticipation}
        />
      }
      clickHere={<LaunchpadDetailClickHereContainer />}
      footer={<Footer />}
    />
  );
};

export default LaunchpadDetail;
