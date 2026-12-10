import BigNumber from "bignumber.js";
import React from "react";

import MissingLogo from "@components/common/missing-logo/MissingLogo";
import { RewardTooltipContentWrapper } from "@components/common/reward-tooltip-content/RewardTooltipContent.styles";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { PortfolioRewardTokenModel } from "@models/portfolio/portfolio-rewards-model";
import { TokenModel } from "@models/token/token-model";
import { formatOtherPrice, formatPoolPairAmount } from "@utils/new-number-utils";

export interface ClaimedRewardRow {
  /** Display metadata of the reward token. */
  token: TokenModel;
  /** Raw amount and decimals as reported by the API. */
  reward: PortfolioRewardTokenModel;
}

export interface ClaimedRewardGroup {
  key: string;
  title: string;
  usdValue: string | null;
  rows: ClaimedRewardRow[];
}

interface ClaimedRewardTooltipContentProps {
  groups: ClaimedRewardGroup[];
}

const ClaimedRewardTooltipContent: React.FC<ClaimedRewardTooltipContentProps> = ({ groups }) => {
  const { getGnotPath } = useGnotToGnot();

  return (
    <RewardTooltipContentWrapper>
      {groups.map((group, index) => (
        <React.Fragment key={group.key}>
          <div className="list">
            <span className="title">{group.title}</span>
            <span className="title">{formatOtherPrice(group.usdValue, { isKMB: false })}</span>
          </div>
          {group.rows.map(({ token, reward }) => {
            const displayToken = getGnotPath(token);

            return (
              <div key={reward.tokenPath} className="list">
                <div className="coin-info">
                  <MissingLogo
                    symbol={displayToken.symbol}
                    url={displayToken.logoURI}
                    className="token-logo"
                    width={20}
                    mobileWidth={20}
                  />
                  <span className="position">{displayToken.displaySymbol}</span>
                </div>
                <span className="position">
                  {formatPoolPairAmount(BigNumber(reward.amount).shiftedBy(-reward.decimals), {
                    decimals: reward.decimals,
                    isKMB: false,
                  })}
                </span>
              </div>
            );
          })}
          {index < groups.length - 1 && <div className="divider" />}
        </React.Fragment>
      ))}
    </RewardTooltipContentWrapper>
  );
};

export default ClaimedRewardTooltipContent;
