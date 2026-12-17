import React from "react";
import { useTranslation } from "react-i18next";

import { PoolDetailModel } from "@models/pool/pool-detail-model";
import { PoolStakingModel } from "@models/pool/pool-staking";
import { PoolStakingSummaryModel } from "@models/pool/pool-staking-summary";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { DEVICE_TYPE } from "@styles/media";

import StakingContent from "./staking-content/StakingContent";
import StakingHeader from "./staking-header/StakingHeader";

import { StakingAnchor, StakingWrapper } from "./Staking.styles";

interface StakingProps {
  pool: PoolDetailModel | null;
  totalApr: string;
  stakedPosition: PoolPositionModel[];
  hasStakedPositions: boolean;
  hasPositionError: boolean;
  positionsUnavailable: boolean;
  onRetryPositions: () => void;
  poolStakings: PoolStakingModel[];
  stakingSummary: PoolStakingSummaryModel | null;
  stakingSummaryLoading: boolean;
  breakpoint: DEVICE_TYPE;
  mobile: boolean;
  isDisabledButton: boolean;
  type: number;
  handleClickStakeRedirect: () => void;
  handleClickUnStakeRedirect: () => void;
  loading: boolean;
  isOtherPosition: boolean;
  hasPoolStaking: boolean;
  onOpenVideoGuide: (type: "STAKING") => void;
}

const Staking: React.FC<StakingProps> = ({
  pool,
  totalApr,
  stakedPosition,
  hasStakedPositions,
  hasPositionError,
  positionsUnavailable,
  onRetryPositions,
  poolStakings,
  stakingSummary,
  stakingSummaryLoading,
  breakpoint,
  mobile,
  isDisabledButton,
  type,
  handleClickStakeRedirect,
  handleClickUnStakeRedirect,
  loading,
  isOtherPosition,
  hasPoolStaking,
  onOpenVideoGuide,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <StakingAnchor id="staking" />
      <StakingWrapper>
        <StakingHeader
          breakpoint={breakpoint}
          isDisabledButton={isDisabledButton}
          handleClickStakeRedirect={handleClickStakeRedirect}
          handleClickUnStakeRedirect={handleClickUnStakeRedirect}
          canUnstake={hasStakedPositions}
          isOtherPosition={isOtherPosition}
          canStake={(pool?.rewardTokens?.length || 0) > 0}
          onOpenVideoGuide={onOpenVideoGuide}
        />
        {hasPositionError && (
          <div role="alert">
            {t("Error:issues")}{" "}
            <button type="button" onClick={onRetryPositions}>
              {t("Pool:chart.retry")}
            </button>
          </div>
        )}
        {!positionsUnavailable && (
          <StakingContent
            pool={pool}
            totalApr={totalApr}
            stakedPosition={stakedPosition}
            poolStakings={poolStakings}
            stakingSummary={stakingSummary}
            stakingSummaryLoading={stakingSummaryLoading}
            breakpoint={breakpoint}
            mobile={mobile}
            type={type}
            loading={loading}
            hasPoolStaking={hasPoolStaking}
          />
        )}
      </StakingWrapper>
    </>
  );
};

export default Staking;
