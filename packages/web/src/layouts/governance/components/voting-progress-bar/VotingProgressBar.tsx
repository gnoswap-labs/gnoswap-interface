import { css, Global, Theme } from "@emotion/react";
import BigNumber from "bignumber.js";
import React from "react";
import { Trans, useTranslation } from "react-i18next";

import FloatingTooltip from "@components/common/tooltip/FloatingTooltip";

import { ProgressBar, ProgressWrapper, ProposalTooltipContent } from "./VotingProgressBar.styles";
import IconPassed from "@components/common/icons/IconPassed";
import Tooltip from "@components/common/tooltip/Tooltip";
interface VotingProgressBarProps {
  max: BigNumber;
  yes: BigNumber;
  no: BigNumber;
  isMajorityVoted: boolean;
  hideNumber?: boolean;
  tooltipTextI18nKey?: string;
}

const VotingProgressBar: React.FC<VotingProgressBarProps> = ({
  max,
  yes,
  no,
  isMajorityVoted,
  hideNumber,
  tooltipTextI18nKey,
}) => {
  const { t } = useTranslation();

  const hasVoted = yes.isGreaterThan(0) || no.isGreaterThan(0);

  const getProgressRate = (value: BigNumber) =>
    max.isGreaterThan(0) ? BigNumber.minimum(value.times(100).dividedBy(max), 100) : BigNumber(0);

  const yesRate = getProgressRate(yes);
  const noRate = getProgressRate(no);
  const totalRate = BigNumber.minimum(yesRate.plus(noRate), 100);

  return (
    <ProgressWrapper>
      <ProgressBar rateWidth={`${yesRate.toFixed()}%`} noOfQuorumWidth={`${totalRate.toFixed()}%`}>
        <FloatingTooltip
          className="float-progress"
          position="top"
          content={`${t("Governance:vote.yes")} ${yesRate.decimalPlaces(2).toFormat()}%`}
        >
          <div className="progress-bar-yes-of-quorum progress-bar-rate" />
        </FloatingTooltip>
        <FloatingTooltip
          className="float-progress"
          position="top"
          content={`${t("Governance:vote.no")} ${noRate.decimalPlaces(2).toFormat()}%`}
        >
          <div className="progress-bar-no-of-quorum progress-bar-rate" />
        </FloatingTooltip>
      </ProgressBar>
      {!hideNumber && (
        <div className="progress-value">
          <Tooltip
            forcedClose={!hasVoted}
            placement="top"
            FloatingContent={
              <ProposalTooltipContent>
                <Trans
                  components={{ br: <br /> }}
                  ns="Governance"
                  i18nKey={tooltipTextI18nKey}
                  className="tooltip-contents"
                />
              </ProposalTooltipContent>
            }
          >
            <span className={isMajorityVoted ? "passed" : ""}>
              {isMajorityVoted && <IconPassed />}
              {yes.plus(no).decimalPlaces(3).toFormat()}
            </span>
          </Tooltip>
          /<div> {max.decimalPlaces(3).toFormat()}</div>
        </div>
      )}
      <ToolTipGlobalStyle />
    </ProgressWrapper>
  );
};

export default VotingProgressBar;

const ToolTipGlobalStyle = () => {
  return (
    <Global
      styles={(theme: Theme) => css`
        .float-progress {
          svg {
            fill: ${theme.color.background02};
          }
          div {
            font-size: 14px;
            font-weight: 700;
            background-color: ${theme.color.background02};
          }
        }
      `}
    />
  );
};
