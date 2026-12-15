import { useTheme } from "@emotion/react";
import BigNumber from "bignumber.js";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { IconTriangleWarningOutlined } from "@components/common/icons/IconTriangleWarningOutlined";
import MissingLogo from "@components/common/missing-logo/MissingLogo";
import { LoadButton } from "@components/wallet/asset-button/AssetButton.styles";
import {
  hasUnrefreshedRewardTargets,
  type PortfolioRewardClaimControls,
} from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
  PortfolioRewardSectionType,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";
import { TokenModel } from "@models/token/token-model";
import { formatOtherPrice, formatPoolPairAmount } from "@utils/new-number-utils";
import { makeFallbackRewardToken, makeRewardTokenMap } from "@utils/position-reward-utils";

import { buildRewardSectionClaims, RewardClaimAction, RewardSectionClaim } from "./reward-claim-actions";
import { RewardBreakdownWrapper, VisuallyHidden } from "./RewardBreakdownTooltipContent.styles";

const SECTION_LABEL_KEYS: Record<PortfolioRewardSectionType, string> = {
  SWAP_FEES: "Wallet:overral.rewardBreakdown.section.swapFees",
  POSITION_STAKING_REWARDS: "Wallet:overral.rewardBreakdown.section.positionStaking",
  GNS_DELEGATION_REWARDS: "Wallet:overral.rewardBreakdown.section.gnsDelegation",
  LAUNCHPAD_REWARDS: "Wallet:overral.rewardBreakdown.section.launchpad",
};

export interface RewardBreakdownClaim {
  targets: PortfolioRewardClaimTarget[];
  controls: PortfolioRewardClaimControls;
}

export interface RewardBreakdownTooltipContentProps {
  /** Names the scroll region for assistive technology. */
  label: string;
  bucket: PortfolioRewardBucketModel;
  tokens: TokenModel[];
  /** Scrolls a long breakdown itself when the tooltip does not. */
  scrollable?: boolean;
  claim?: RewardBreakdownClaim;
}

const RewardBreakdownTooltipContent: React.FC<RewardBreakdownTooltipContentProps> = ({
  label,
  bucket,
  tokens,
  scrollable = false,
  claim,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const { getGnotPath } = useGnotToGnot();
  const tokenByPath = useMemo(() => makeRewardTokenMap(tokens), [tokens]);
  const claimTargets = claim?.targets;
  const sectionClaims = useMemo(
    () => (claimTargets ? buildRewardSectionClaims(bucket, claimTargets) : null),
    [bucket, claimTargets],
  );
  const controls = claim?.controls;

  const displayToken = (tokenPath: string) => {
    const token = tokenByPath.get(tokenPath) ?? makeFallbackRewardToken(tokenPath);
    // Wrapped GNOT is shown as GNOT once the native token metadata is known.
    const display = getGnotPath(token);
    return {
      label: display.displaySymbol || display.symbol || token.displaySymbol || token.symbol,
      symbol: display.symbol || token.symbol,
      logoURI: display.logoURI || token.logoURI,
    };
  };

  const targetLabel = (target: PortfolioRewardClaimTarget): string => {
    const route = target.type === "LAUNCH_PROTOCOL" || target.type === "LAUNCH_EMISSION"
      ? ` (${t("HeaderFooter:launchpad")})`
      : "";
    switch (target.type) {
      case "LP_FEE":
      case "LP_STAKING":
        return t("Wallet:overral.rewardBreakdown.target.position", { id: target.positionId });
      case "LAUNCH_DEPOSIT":
        return t("Wallet:overral.rewardBreakdown.target.deposit", { id: target.depositId });
      case "GOV_PROTOCOL":
      case "LAUNCH_PROTOCOL":
        // The token and delegation route distinguish each protocol fee claim.
        return t("Wallet:overral.rewardBreakdown.target.protocolFee", {
          token: displayToken(target.tokenPath ?? "").label,
        }) + route;
      case "GOV_EMISSION":
      case "LAUNCH_EMISSION":
        return t("Wallet:overral.rewardBreakdown.target.emission") + route;
    }
  };

  const renderItemLimit = (limitControls: PortfolioRewardClaimControls, action: RewardClaimAction) =>
    limitControls.limitedKeys.has(action.key) && (
      <span className="item-limit" role="status">
        <IconTriangleWarningOutlined width="12" height="12" stroke={theme.color.goldenrod} />
        {t("Wallet:overral.rewardBreakdown.itemLimit")}
      </span>
    );

  // The hidden subject keeps every button's name unique.
  const renderClaimButton = (
    claimControls: PortfolioRewardClaimControls,
    action: RewardClaimAction,
    subject: string,
    claimLabel = subject,
  ) => {
    const refreshing = action.targets.some(target => claimControls.refreshingTargetIds.has(target.id));
    return (
      <LoadButton
        type="button"
        className="claim-button"
        disabled={claimControls.isClaiming || refreshing}
        aria-busy={claimControls.claimingKey === action.key || refreshing || undefined}
        onClick={() => claimControls.claim(action.key, action.targets, action.usdValue, claimLabel)}
      >
        <span className="claim-badge">{t("Wallet:overral.rewardBreakdown.claim")}</span>
        <VisuallyHidden> {subject}</VisuallyHidden>
      </LoadButton>
    );
  };

  const renderRow = (token: PortfolioRewardTokenModel) => {
    const display = displayToken(token.tokenPath);

    return (
      <li key={token.tokenPath}>
        <div className="list">
          <div className="coin-info">
            <MissingLogo
              symbol={display.symbol}
              url={display.logoURI}
              className="token-logo"
              width={20}
              mobileWidth={20}
            />
            <span className="content symbol">{display.label}</span>
          </div>
          <span className="content amount">
            {formatPoolPairAmount(BigNumber(token.amount).shiftedBy(-token.decimals), {
              decimals: token.decimals,
              isKMB: false,
            })}
          </span>
        </div>
      </li>
    );
  };

  // Split a limited or partially refreshing section so unaffected targets remain claimable.
  const renderSectionLimit = (
    limitControls: PortfolioRewardClaimControls,
    sectionClaim: RewardSectionClaim,
    section: PortfolioRewardSectionModel,
    sectionLabel: string,
  ) => {
    const limited = limitControls.limitedKeys.has(sectionClaim.action.key);
    const unrefreshed = hasUnrefreshedRewardTargets(
      sectionClaim.action.targets,
      limitControls.refreshingTargetIds,
    );
    const allRefreshing = sectionClaim.action.targets.every(target => limitControls.refreshingTargetIds.has(target.id));
    if (allRefreshing || (!limited && !unrefreshed)) {
      return limited ? <div className="section-limit">{renderItemLimit(limitControls, sectionClaim.action)}</div> : null;
    }
    if (sectionClaim.targetActions.length === 1) {
      return limited ? <div className="section-limit">{renderItemLimit(limitControls, sectionClaim.action)}</div> : null;
    }
    const byPosition = section.section === "SWAP_FEES" || section.section === "POSITION_STAKING_REWARDS";
    const positionTokens = new Map<string, { path: string; decimals: number; label: string }[]>();
    if (byPosition) {
      for (const token of section.tokens) {
        if (!BigNumber(token.amount).isGreaterThan(0)) continue;
        const entry = { path: token.tokenPath, decimals: token.decimals, label: displayToken(token.tokenPath).label };
        for (const id of token.claimTargetIds) {
          const list = positionTokens.get(id);
          if (list) list.push(entry);
          else positionTokens.set(id, [entry]);
        }
      }
    }
    return (
      <div className="section-limit claim-target-card">
        {renderItemLimit(limitControls, sectionClaim.action)}
        <ul className="targets">
          {sectionClaim.targetActions.map(action => {
            const target = action.targets[0];
            const actionLabel = targetLabel(target);
            const tokens = positionTokens.get(target.id);
            const amounts = tokens && new Map(target.tokenAmounts?.map(item => [item.tokenPath, item.amount]));
            return (
              <li className="target" key={action.key}>
                <div className="target-info">
                  <span className="content">{actionLabel}</span>
                  {tokens && amounts && (
                    <span className="position-tokens">
                      {tokens.flatMap(token => {
                        const amount = amounts.get(token.path);
                        return amount === undefined ? [] : [
                          `${formatPoolPairAmount(BigNumber(amount).shiftedBy(-token.decimals), {
                            decimals: token.decimals,
                            isKMB: false,
                          })} ${token.label}`,
                        ];
                      }).join(" · ")}
                    </span>
                  )}
                  {renderItemLimit(limitControls, action)}
                </div>
                {renderClaimButton(limitControls, action, `${sectionLabel} ${actionLabel}`, actionLabel)}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderSection = (section: PortfolioRewardSectionModel, sectionIndex: number) => {
    const sectionLabel = t(SECTION_LABEL_KEYS[section.section]);
    const sectionClaim = sectionClaims?.get(section.section);

    return (
      <React.Fragment key={section.section}>
        {(sectionIndex > 0 || controls?.limitExceeded) && <div className="divider" />}
        <div className="section">
          <div className="list section-heading">
            <span className="title">{sectionLabel}</span>
            <div className="section-values">
              <span className="title subtotal">{formatOtherPrice(section.usdValue, { isKMB: false })}</span>
              {controls && sectionClaim && renderClaimButton(controls, sectionClaim.action, sectionLabel)}
            </div>
          </div>
          {section.tokens.length > 0 && <ul className="rows">{section.tokens.map(renderRow)}</ul>}
          {controls && sectionClaim && renderSectionLimit(controls, sectionClaim, section, sectionLabel)}
        </div>
      </React.Fragment>
    );
  };

  const className = [scrollable ? "scrollable" : "", claim ? "claiming" : ""].join(" ").trim();

  return (
    <RewardBreakdownWrapper
      className={className || undefined}
      {...(scrollable ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
    >
      {controls?.limitExceeded && (
        <div className="limit-notice" role="status">
          <IconTriangleWarningOutlined stroke={theme.color.goldenrod} />
          <span>{t("Wallet:overral.claimAll.limit")}</span>
        </div>
      )}
      {bucket.sections.map(renderSection)}
    </RewardBreakdownWrapper>
  );
};

export default RewardBreakdownTooltipContent;
