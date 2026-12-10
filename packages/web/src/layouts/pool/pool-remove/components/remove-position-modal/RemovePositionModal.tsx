import React, { useCallback, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import BigNumber from "bignumber.js";

import Badge, { BADGE_TYPE } from "@components/common/badge/Badge";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import DoubleLogo from "@components/common/double-logo/DoubleLogo";
import IconClose from "@components/common/icons/IconCancel";
import { IconCircleExclamationMark } from "@components/common/icons/IconExclamationRound";
import IconInfo from "@components/common/icons/IconInfo";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import MissingLogo from "@components/common/missing-logo/MissingLogo";
import Tooltip from "@components/common/tooltip/Tooltip";
import WarningCard from "@components/common/warning-card/WarningCard";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetWithdrawalFee } from "@query/pools";
import { formatOtherPrice, formatPoolPairAmount, formatRate } from "@utils/new-number-utils";

import { GnoProvider } from "@common/clients/gno-provider/gno-provider";

import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import {
  Divider,
  RemovePositionModalWrapper,
  RemoveWarningContentWrapper,
  ToolTipContentWrapper,
} from "./RemovePositionModal.styles";

interface Props {
  selectedPositions: PoolPositionModel[];
  disabled: boolean;
  loading?: boolean;
  scanError?: boolean;
  onRetry?: () => void;
  close: () => void;
  onSubmit: ({ rpcProvider }: { rpcProvider: GnoProvider | null }) => void;
}

const RemovePositionModal: React.FC<Props> = ({ selectedPositions, disabled, loading, scanError, onRetry, close, onSubmit }) => {
  const { t } = useTranslation();

  const { rpcProvider } = useGnoswapContext();
  const { unclaimedFees, totalLiquidityUSD } = usePositionsRewards({
    positions: selectedPositions,
  });
  const { data: withdrawalFee } = useGetWithdrawalFee();
  const onClickClose = useCallback(() => {
    close();
  }, [close]);

  const feeApr = useMemo(() => {
    const positionAprs = selectedPositions.map(position => {
      const aprs = position.rewards.reduce(
        (accum, currentReward) => {
          if (currentReward.rewardToken.rewardType === "SWAP_FEE") {
            accum.fee += currentReward.apr || 0;
          }
          accum.rewards += currentReward.apr || 0;

          return accum;
        },
        { fee: 0, rewards: 0 },
      );
      return { liquidity: position.liquidity, aprs };
    });

    const result = positionAprs.reduce(
      (accum, currentPostionApr) => {
        accum.fee += BigInt((currentPostionApr.aprs.fee * 1000).toFixed(0)) * currentPostionApr.liquidity;
        accum.rewards += BigInt((currentPostionApr.aprs.rewards * 1000).toFixed(0)) * currentPostionApr.liquidity;
        accum.liquidity += currentPostionApr.liquidity;
        return accum;
      },
      { fee: 0n, rewards: 0n, liquidity: 0n },
    );

    if (result.liquidity === 0n) return formatRate(null);

    return formatRate(Number((result.fee / result.liquidity).toString()) / 1000);
  }, [selectedPositions]);

  const hasFee = unclaimedFees.reduce((exist, current) => {
    return exist || (current.amount !== null && BigNumber(current.amount).isGreaterThan(0));
  }, false);

  return (
    <RemovePositionModalWrapper>
      <div className="modal-body">
        <div className="header">
          <h6>{t("RemovePosition:confRemoveModal.title")}</h6>
          <div className="close-wrap" onClick={onClickClose}>
            <IconClose className="close-icon" />
          </div>
        </div>
        <div className="content">
          <div className="box-item">
            <h4>{t("RemovePosition:posi")}</h4>
            <div className="item-content">
              {loading && <div role="status"><LoadingSpinner /></div>}
              {scanError && (
                <div role="alert">
                  {t("Error:issues")}{" "}
                  <button type="button" onClick={onRetry}>{t("Pool:chart.retry")}</button>
                </div>
              )}
              {!loading && !scanError && selectedPositions.map((position, index) => (
                <div key={index}>
                  <div className="label-logo">
                    <DoubleLogo
                      left={position.pool.tokenA.logoURI}
                      right={position.pool.tokenB.logoURI}
                      size={24}
                      leftSymbol={position.pool.tokenA.symbol}
                      rightSymbol={position.pool.tokenB.symbol}
                    />
                    <div>{`${position.pool.tokenA.symbol}/${position.pool.tokenB.symbol}`}</div>
                    <Badge
                      className="position-bar"
                      text={`${Number(position.pool.fee) / 10000}%`}
                      type={BADGE_TYPE.DARK_DEFAULT}
                    />
                  </div>
                  <div className="value">
                    {formatOtherPrice(position.positionUsdValue, {
                      isKMB: false,
                    })}
                  </div>
                </div>
              ))}
            </div>
            {hasFee && (
              <div className="box-item box-item-unclaim">
                <h4>{t("RemovePosition:confRemoveModal.unclaimedFee")}</h4>
                <div className="item-content">
                  {unclaimedFees.map((rewardInfo, index) => (
                    <div key={index} className="item-detail">
                      <div>
                        <div className="label-logo">
                          <MissingLogo
                            symbol={rewardInfo.token.symbol}
                            url={rewardInfo.token.logoURI}
                            width={24}
                            mobileWidth={24}
                            className="image-logo"
                          />
                          <div>{rewardInfo.token.displaySymbol}</div>
                        </div>
                        <div className="value">
                          {formatPoolPairAmount(rewardInfo.amount, {
                            decimals: rewardInfo.token.decimals,
                            isKMB: false,
                          })}
                        </div>
                      </div>
                      <div className="sub-value">{rewardInfo.amountUSD}</div>
                    </div>
                  ))}
                  <div className="protocal-wrapper">
                    <Divider />
                    <div className="protocol">
                      <div>
                        <span className="">{t("RemovePosition:confRemoveModal.protocolFee.label")}</span>
                        <Tooltip
                          placement="top"
                          FloatingContent={
                            <ToolTipContentWrapper width="251px">
                              {t("RemovePosition:confRemoveModal.protocolFee.tooltip")}
                            </ToolTipContentWrapper>
                          }
                        >
                          <IconInfo />
                        </Tooltip>
                      </div>
                      <span className="white-text">{withdrawalFee ? `${(withdrawalFee || 0) / 100}%` : "-"}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
            <Divider />
            <div className="box-item">
              <div className="item-content">
                <div>
                  <div className="label-large">{t("RemovePosition:totalAmt")}</div>
                  <div className="value-large">{totalLiquidityUSD}</div>
                </div>
              </div>
            </div>
            <WarningCard
              title={t("RemovePosition:confRemoveModal.warning.title")}
              icon={<IconCircleExclamationMark />}
              content={
                <RemoveWarningContentWrapper>
                  <Trans
                    ns="RemovePosition"
                    i18nKey="confRemoveModal.warning.content"
                    components={{ span: <span className="remove-percent" /> }}
                    values={{
                      percent: feeApr,
                    }}
                  />
                </RemoveWarningContentWrapper>
              }
            />
            <div className="button-wrapper">
              <Button
                text={t("RemovePosition:confRemoveModal.title")}
                disabled={disabled}
                style={{
                  hierarchy: ButtonHierarchy.Primary,
                  fullWidth: true,
                }}
                className="button-confirm"
                onClick={() => onSubmit({ rpcProvider })}
              />
            </div>
          </div>
        </div>
      </div>
    </RemovePositionModalWrapper>
  );
};

export default RemovePositionModal;
