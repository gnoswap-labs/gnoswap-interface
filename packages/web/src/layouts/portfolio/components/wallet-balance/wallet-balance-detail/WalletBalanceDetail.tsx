import { useTheme } from "@emotion/react";
import BigNumber from "bignumber.js";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { XGNS_TOKEN } from "@common/values/token-constant";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import { IconTriangleWarningOutlined } from "@components/common/icons/IconTriangleWarningOutlined";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import MissingLogo from "@components/common/missing-logo/MissingLogo";
import {
  hasUnrefreshedRewardTargets,
  type PortfolioRewardClaimControls,
} from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import { PORTFOLIO_REWARD_SECTION_TYPES, type PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";
import { TokenModel } from "@models/token/token-model";
import { TokenPriceModel } from "@models/token/token-price-model";
import { useGetStakedPositionsInfinite } from "@query/positions/use-get-staked-positions-infinite";
import { PositionSummaryResponse } from "@repositories/position/response";
import { DEVICE_TYPE } from "@styles/media";
import { formatOtherPrice } from "@utils/new-number-utils";

import RewardBreakdownTooltipContent from "./reward-breakdown-tooltip/RewardBreakdownTooltipContent";
import StakedPostionsTooltipContent from "./sateked-positions-tooltip/StakedPositinosTooltipContent";
import WalletBalanceDetailInfo from "./wallet-balance-detail-info/WalletBalanceDetailInfo";

import { StakedBalanceBreakdown, WalletBalanceDetailWrapper } from "./WalletBalanceDetail.styles";

export interface BalanceDetailInfo {
  availableBalance: string;
  stakedBalance: string;
  stakedGns: string;
  stakedXgnsAmount?: string;
  unstakedLP: string;
  claimableRewards: string;
  loadingBalance: boolean;
  loadingPositions: boolean;
  loadingRewards: boolean;
  totalClaimedRewards: string;
}

export interface WalletBalanceDetailProps {
  balanceDetailInfo: BalanceDetailInfo;
  connected: boolean;
  isSwitchNetwork: boolean;
  claimAll: () => void;
  claimControls: PortfolioRewardClaimControls;
  breakpoint: DEVICE_TYPE;
  portfolioRewards: PortfolioRewardsModel | null;
  positionSummary: PositionSummaryResponse | null;
  tokens: TokenModel[];
  tokenPrices: Record<string, TokenPriceModel>;
}

const WalletBalanceDetail: React.FC<WalletBalanceDetailProps> = ({
  balanceDetailInfo,
  connected,
  claimAll,
  claimControls,
  breakpoint,
  isSwitchNetwork,
  portfolioRewards,
  positionSummary,
  tokens,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const [stakedTooltipActive, setStakedTooltipActive] = useState(false);
  const parsedXgnsAmount =
    balanceDetailInfo.stakedXgnsAmount === undefined ? null : BigNumber(balanceDetailInfo.stakedXgnsAmount);
  const stakedXgnsAmount = parsedXgnsAmount?.isFinite() ? parsedXgnsAmount : null;
  const hasStakedXgns = !!stakedXgnsAmount?.isGreaterThan(0);
  const hasStakedGns = BigNumber(balanceDetailInfo.stakedGns).isGreaterThan(0) || hasStakedXgns;
  // The aggregate may be "-" while one component is unavailable; real components stay inspectable.
  const canShowStakedTooltip =
    connected && !isSwitchNetwork && (hasStakedGns || (positionSummary?.stakedCount ?? 0) > 0);
  const canShowStakedPositions = canShowStakedTooltip && (positionSummary?.stakedCount ?? 0) > 0;
  const stakedPositions = useGetStakedPositionsInfinite({ enabled: canShowStakedPositions });
  const { positions, data, hasNextPage, isFetching, isError, fetchNextPage } = stakedPositions;

  // Filtered raw pages must advance even before there is any floating content to measure.
  useEffect(() => {
    if (
      canShowStakedPositions &&
      stakedTooltipActive &&
      positions.length === 0 &&
      data &&
      hasNextPage &&
      !isFetching &&
      !isError
    ) {
      void fetchNextPage();
    }
  }, [
    canShowStakedPositions,
    stakedTooltipActive,
    positions.length,
    data,
    hasNextPage,
    isFetching,
    isError,
    fetchNextPage,
  ]);

  const rewards = connected && !isSwitchNetwork ? portfolioRewards : null;
  const hasClaimTargets = !!rewards && rewards.claimTargets.length > 0;
  const canClaimAll = hasClaimTargets && rewards.claimable.sections.length === PORTFOLIO_REWARD_SECTION_TYPES.length;
  const claimAllUnrefreshed = !!rewards && hasUnrefreshedRewardTargets(
    rewards.claimTargets,
    claimControls.refreshingTargetIds,
  );

  return (
    <WalletBalanceDetailWrapper>
      <WalletBalanceDetailInfo
        loading={balanceDetailInfo.loadingBalance}
        title={t("Wallet:overral.availBal.label")}
        value={balanceDetailInfo.availableBalance}
        tooltip={t("Wallet:overral.availBal.tooltip")}
        connected={connected}
        isSwitchNetwork={isSwitchNetwork}
        breakpoint={breakpoint}
      />
      <WalletBalanceDetailInfo
        loading={balanceDetailInfo.loadingPositions}
        title={t("Wallet:overral.stakedPosi.label")}
        value={balanceDetailInfo.stakedBalance}
        tooltip={t("Wallet:overral.stakedPosi.tooltip")}
        connected={connected}
        isSwitchNetwork={isSwitchNetwork}
        valueTooltip={
          canShowStakedTooltip ? (
            <div>
              <StakedBalanceBreakdown>
                <div className="list">
                  <span className="title">{t("Wallet:overral.stakedPosi.gnsLabel")}</span>
                  <span className="title">{formatOtherPrice(balanceDetailInfo.stakedGns, { isKMB: false })}</span>
                </div>
                {hasStakedXgns && stakedXgnsAmount && (
                  <div className="list">
                    <div className="coin-info">
                      <MissingLogo
                        symbol={XGNS_TOKEN.symbol}
                        url={XGNS_TOKEN.logoURI}
                        className="token-logo"
                        width={20}
                        mobileWidth={20}
                      />
                      <span className="content">{XGNS_TOKEN.displaySymbol}</span>
                    </div>
                    <span className="content">{stakedXgnsAmount.toFormat()}</span>
                  </div>
                )}
                <div className="divider" />
                <div className="list">
                  <span className="title">{t("Wallet:overral.stakedPosi.lpLabel")}</span>
                  <span className="title">{formatOtherPrice(positionSummary?.stakedUsd, { isKMB: false })}</span>
                </div>
              </StakedBalanceBreakdown>
              {canShowStakedPositions && (
                <StakedPostionsTooltipContent count={positionSummary?.stakedCount ?? 0} query={stakedPositions} />
              )}
            </div>
          ) : undefined
        }
        interactiveValueTooltip
        valueTooltipReady={
          positions.length > 0 || (hasStakedGns && (!canShowStakedPositions || isError || (!!data && !hasNextPage)))
        }
        valueTooltipActive={stakedTooltipActive}
        valueTooltipScope={stakedPositions.scopeKey}
        onValueTooltipInteractionChange={active => {
          if (active && !stakedTooltipActive && canShowStakedPositions && isError && !data && !isFetching) {
            void stakedPositions.refetch();
          }
          setStakedTooltipActive(active);
        }}
        breakpoint={breakpoint}
      />
      <WalletBalanceDetailInfo
        loading={balanceDetailInfo.loadingRewards}
        title={t("Wallet:overral.totalClaimed.label")}
        value={balanceDetailInfo.totalClaimedRewards}
        tooltip={t("Wallet:overral.totalClaimed.tooltip")}
        connected={connected}
        isSwitchNetwork={isSwitchNetwork}
        valueTooltip={
          rewards ? (
            <RewardBreakdownTooltipContent
              label={t("Wallet:overral.totalClaimed.label")}
              bucket={rewards.claimed}
              tokens={tokens}
              scrollable
            />
          ) : undefined
        }
        interactiveValueTooltip
        focusableValueTooltip
        breakpoint={breakpoint}
      />
      <WalletBalanceDetailInfo
        loading={balanceDetailInfo.loadingRewards}
        title={t("Wallet:overral.claimableReward.label")}
        tooltip={t("Wallet:overral.claimableReward.tooltip")}
        value={balanceDetailInfo.claimableRewards}
        connected={connected}
        isSwitchNetwork={isSwitchNetwork}
        valueTooltip={
          rewards ? (
            <RewardBreakdownTooltipContent
              label={t("Wallet:overral.claimableReward.label")}
              bucket={rewards.claimable}
              tokens={tokens}
              scrollable
              claim={hasClaimTargets ? { targets: rewards.claimTargets, controls: claimControls } : undefined}
            />
          ) : undefined
        }
        interactiveValueTooltip
        focusableValueTooltip
        valueTooltipOpenRequest={claimControls.limitNotice}
        className="claimable-rewards"
        button={
          canClaimAll ? (
            <Button
              style={{
                minWidth: 86,
                fontType: "p1",
                padding: claimControls.isClaimingAll ? "8px 16px" : "10px 16px",
                hierarchy: ButtonHierarchy.Primary,
                gap: "4px",
              }}
              text={claimControls.isClaimingAll ? "" : t("Wallet:overral.claimAll.btn")}
              onClick={claimAll}
              disabled={claimControls.isClaiming || claimAllUnrefreshed}
              leftIcon={
                claimControls.isClaimingAll ? (
                  <LoadingSpinner className="loading-button" />
                ) : claimControls.limitExceeded ? (
                  <span className="claim-limit-icon" role="img" aria-label={t("Wallet:overral.claimAll.limitIcon")}>
                    <IconTriangleWarningOutlined stroke={theme.color.goldenrod} />
                  </span>
                ) : undefined
              }
            />
          ) : undefined
        }
        breakpoint={breakpoint}
      />
    </WalletBalanceDetailWrapper>
  );
};

export default WalletBalanceDetail;
