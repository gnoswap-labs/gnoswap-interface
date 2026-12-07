import { useTheme } from "@emotion/react";
import BigNumber from "bignumber.js";
import React, { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import IconArrowDown from "@components/common/icons/IconArrowDown";
import { IconTriangleWarningOutlined } from "@components/common/icons/IconTriangleWarningOutlined";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import MissingLogo from "@components/common/missing-logo/MissingLogo";
import type { PortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionType,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";
import { TokenModel } from "@models/token/token-model";
import { formatOtherPrice, formatPoolPairAmount } from "@utils/new-number-utils";
import { makeFallbackRewardToken, makeRewardTokenMap } from "@utils/position-reward-utils";

import { buildRewardRowClaims, getRewardRowKey, isPerTargetClaim, RewardClaimAction } from "./reward-claim-actions";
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
  /** Individual claims, offered after Claim All exceeded the transaction limit. */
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
  const idPrefix = useId();
  const { getGnotPath } = useGnotToGnot();
  const [expandedRows, setExpandedRows] = useState<ReadonlySet<string>>(() => new Set());
  const tokenByPath = useMemo(() => makeRewardTokenMap(tokens), [tokens]);
  const claimTargets = claim?.targets;
  const rowClaims = useMemo(
    () => (claimTargets ? buildRewardRowClaims(bucket, claimTargets) : null),
    [bucket, claimTargets],
  );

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
    switch (target.type) {
      case "LP_FEE":
      case "LP_STAKING":
        return t("Wallet:overral.rewardBreakdown.target.position", { id: target.positionId });
      case "LAUNCH_DEPOSIT":
        return t("Wallet:overral.rewardBreakdown.target.deposit", { id: target.depositId });
      case "GOV_PROTOCOL":
      case "LAUNCH_PROTOCOL":
        return t("Wallet:overral.rewardBreakdown.target.protocolFee");
      case "GOV_EMISSION":
      case "LAUNCH_EMISSION":
        return t("Wallet:overral.rewardBreakdown.target.emission");
    }
  };

  const relatedTokens = (action: RewardClaimAction) =>
    action.relatedTokenPaths.length > 0
      ? t("Wallet:overral.rewardBreakdown.alsoClaims", {
          tokens: action.relatedTokenPaths.map(tokenPath => displayToken(tokenPath).label).join(", "),
        })
      : null;

  const toggleRow = (rowKey: string) =>
    setExpandedRows(current => {
      const next = new Set(current);
      if (!next.delete(rowKey)) next.add(rowKey);
      return next;
    });

  const renderItemLimit = (controls: PortfolioRewardClaimControls, action: RewardClaimAction) =>
    controls.limitedKeys.has(action.key) && (
      <span className="item-limit" role="status">
        <IconTriangleWarningOutlined width="12" height="12" stroke={theme.color.goldenrod} />
        {t("Wallet:overral.rewardBreakdown.itemLimit")}
      </span>
    );

  const renderClaimButton = (controls: PortfolioRewardClaimControls, action: RewardClaimAction, subject: string) => (
    <Button
      className="claim-button"
      style={{ hierarchy: ButtonHierarchy.Primary, fontType: "p3", padding: "6px 12px", gap: "4px" }}
      leftIcon={
        controls.claimingKey === action.key ? <LoadingSpinner className="claim-loading" size="SMALL" /> : undefined
      }
      text={
        <>
          {t("Wallet:overral.rewardBreakdown.claim")}
          <VisuallyHidden> {subject}</VisuallyHidden>
        </>
      }
      disabled={controls.isClaiming}
      onClick={() => controls.claim(action.key, action.targets, action.usdValue)}
    />
  );

  const renderRow = (section: PortfolioRewardSectionType, token: PortfolioRewardTokenModel, rowIndex: string) => {
    const rowKey = getRewardRowKey(section, token.tokenPath);
    const display = displayToken(token.tokenPath);
    const symbol = display.label;
    const rowClaim = rowClaims?.get(rowKey);
    const controls = claim?.controls;
    const targetsId = `${idPrefix}-targets-${rowIndex}`;
    const expanded = expandedRows.has(rowKey);

    const directDetails =
      rowClaim?.kind === "direct"
        ? [
            rowClaim.action.targets.length === 1 && isPerTargetClaim(rowClaim.action.targets[0])
              ? targetLabel(rowClaim.action.targets[0])
              : null,
            relatedTokens(rowClaim.action),
          ].filter((detail): detail is string => !!detail)
        : [];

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
            <span className="content symbol">{symbol}</span>
            {(token.usdCoverage === "PARTIAL" || token.usdCoverage === "NONE") && (
              <span className="mark">
                <span aria-hidden="true">*</span>
                <VisuallyHidden>{t("Wallet:overral.rewardBreakdown.noPrice")}</VisuallyHidden>
              </span>
            )}
          </div>
          <div className="row-end">
            <span className="content">
              {formatPoolPairAmount(BigNumber(token.amount).shiftedBy(-token.decimals), {
                decimals: token.decimals,
                isKMB: false,
              })}
            </span>
            {controls && rowClaim?.kind === "direct" && renderClaimButton(controls, rowClaim.action, symbol)}
            {controls && rowClaim?.kind === "perTarget" && (
              <button
                type="button"
                className="select-toggle"
                aria-expanded={expanded}
                aria-controls={targetsId}
                onClick={() => toggleRow(rowKey)}
              >
                {t("Wallet:overral.rewardBreakdown.select")}
                <VisuallyHidden> {symbol}</VisuallyHidden>
                <IconArrowDown fill={theme.color.icon03} />
              </button>
            )}
          </div>
        </div>
        {controls &&
          rowClaim?.kind === "direct" &&
          (directDetails.length > 0 || controls.limitedKeys.has(rowClaim.action.key)) && (
            <div className="detail">
              {directDetails.length > 0 && <span>{directDetails.join(" · ")}</span>}
              {renderItemLimit(controls, rowClaim.action)}
            </div>
          )}
        {controls && rowClaim?.kind === "perTarget" && (
          <ul className="targets" id={targetsId} hidden={!expanded}>
            {rowClaim.actions.map(action => {
              const actionLabel = targetLabel(action.targets[0]);
              const related = relatedTokens(action);
              return (
                <li className="target" key={action.key}>
                  <div className="target-info">
                    <span className="content">{actionLabel}</span>
                    {related && <span className="related">{related}</span>}
                    {renderItemLimit(controls, action)}
                  </div>
                  {renderClaimButton(controls, action, `${symbol} ${actionLabel}`)}
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  const className = [scrollable ? "scrollable" : "", claim ? "claiming" : ""].join(" ").trim();

  return (
    <RewardBreakdownWrapper
      className={className || undefined}
      {...(scrollable ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
    >
      {claim && (
        <div className="limit-notice" role="status">
          <IconTriangleWarningOutlined stroke={theme.color.goldenrod} />
          <span>{t("Wallet:overral.claimAll.limit")}</span>
        </div>
      )}
      {bucket.sections.map((section, sectionIndex) => (
        <React.Fragment key={section.section}>
          {(sectionIndex > 0 || claim) && <div className="divider" />}
          <div className="section">
            <div className="list">
              <span className="title">{t(SECTION_LABEL_KEYS[section.section])}</span>
              {/* A real "0" shows $0; a null subtotal that nothing could value shows "-". */}
              <span className="title">{formatOtherPrice(section.usdValue, { isKMB: false })}</span>
            </div>
            {section.tokens.length > 0 && (
              <ul className="rows">
                {section.tokens.map((token, tokenIndex) =>
                  renderRow(section.section, token, `${sectionIndex}-${tokenIndex}`),
                )}
              </ul>
            )}
          </div>
        </React.Fragment>
      ))}
      {(bucket.usdCoverage === "PARTIAL" || bucket.usdCoverage === "NONE") && (
        <p className="note">
          <span aria-hidden="true">* </span>
          {t("Wallet:overral.rewardBreakdown.missingPrice")}
        </p>
      )}
    </RewardBreakdownWrapper>
  );
};

export default RewardBreakdownTooltipContent;
