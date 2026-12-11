import { useTheme } from "@emotion/react";
import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { useAtomValue } from "jotai";
import React, { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { wideTroughSafePolygon } from "@components/common/tooltip/wide-trough-safe-polygon";
import { formatXgnsApr, UNAVAILABLE_APR, useXgnsAprCopy } from "@layouts/governance/xgns-apr/xgns-apr";
import type { GovernanceAPRHistory as APRHistoryDay } from "@repositories/governance";
import { ThemeState } from "@states/index";
import { Z_INDEX } from "@styles/zIndex";

import GovernanceAPRHistory from "./GovernanceAPRHistory";
import {
  GovernanceAPRBreakdownWrapper,
  GovernanceAPRHistoryPanel,
  GovernanceAPRHistoryTooltipContent,
} from "./GovernanceAPRBreakdown.styles";
import GovernanceAPRValue from "./GovernanceAPRValue";

export interface GovernanceAPRBreakdownProps {
  /** Estimated total xGNS APR (`apy` from the summary API). */
  totalApr?: string;
  /** Protocol fee APR, 7D average. Missing renders a dash; never derived from the total. */
  protocolFeeApr?: string;
  /** GNS emission APR, 7D average. Missing renders a dash. */
  emissionApr?: string;
  /** Daily total APR rows; missing UTC dates remain visible as unavailable in the seven-day table. */
  aprHistory?: APRHistoryDay[];
}

const GovernanceAPRBreakdown: React.FC<GovernanceAPRBreakdownProps> = ({
  totalApr,
  protocolFeeApr,
  emissionApr,
  aprHistory = [],
}) => {
  const { i18n } = useTranslation();
  const tApr = useXgnsAprCopy();
  const theme = useTheme();
  const themeKey = useAtomValue(ThemeState.themeKey);

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const arrowRef = useRef(null);
  const historyContentRef = useRef<HTMLDivElement>(null);
  const historyPanelId = useId();

  const { refs, strategy, x, y, context } = useFloating({
    open: isHistoryOpen,
    onOpenChange: setIsHistoryOpen,
    placement: "bottom-start",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(14),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          elements.floating.style.setProperty("--apr-history-available-height", `${Math.max(0, availableHeight)}px`);
          const content = historyContentRef.current;
          if (content) {
            content.style.overscrollBehaviorY = content.scrollHeight > content.clientHeight ? "contain" : "auto";
          }
        },
      }),
      arrow({ element: arrowRef }),
    ],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { move: false, handleClose: wideTroughSafePolygon() }),
    useFocus(context),
    useClick(context),
    useDismiss(context),
    useRole(context, { role: "dialog" }),
  ]);

  const unavailableLabel = tApr("unavailable");
  const formattedTotal = formatXgnsApr(totalApr);

  const components = [
    {
      key: "protocolFees",
      label: tApr("fees"),
      period: tApr("periodShort"),
      value: protocolFeeApr,
    },
    { key: "emission", label: tApr("emissionShort"), period: tApr("periodShort"), value: emissionApr },
  ] as const;

  return (
    <GovernanceAPRBreakdownWrapper className="apr-breakdown">
      <span className="apr-total">
        <button
          type="button"
          className="apr-history-trigger"
          ref={refs.setReference}
          aria-label={`${formattedTotal === UNAVAILABLE_APR ? unavailableLabel : formattedTotal} ${tApr("history")}`}
          aria-expanded={isHistoryOpen}
          aria-controls={isHistoryOpen ? historyPanelId : undefined}
          {...getReferenceProps()}
        >
          <GovernanceAPRValue value={formattedTotal} unavailableLabel={unavailableLabel} />
        </button>
      </span>
      <dl className="apr-components">
        {components.map(({ key, label, period, value }) => (
          <div className="apr-component" key={key}>
            <dt>
              <span className="apr-component-label">{label}</span>
              <span className="apr-component-period">({period})</span>
            </dt>
            <dd>
              <GovernanceAPRValue value={formatXgnsApr(value)} unavailableLabel={unavailableLabel} />
            </dd>
          </div>
        ))}
      </dl>
      {isHistoryOpen && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              id={historyPanelId}
              aria-label={tApr("history")}
              style={{
                position: strategy,
                top: y ?? 0,
                left: x ?? 0,
                visibility: x == null ? "hidden" : "visible",
                zIndex: Z_INDEX.modalTooltip,
              }}
              {...getFloatingProps()}
            >
              <FloatingArrow
                ref={arrowRef}
                context={context}
                fill={theme.color.background02}
                width={20}
                height={14}
                tipRadius={4}
              />
              <GovernanceAPRHistoryTooltipContent ref={historyContentRef} themeKey={themeKey}>
                <GovernanceAPRHistoryPanel>
                  <GovernanceAPRHistory
                    days={aprHistory}
                    dateLabel={tApr("date")}
                    dailyAprLabel={tApr("dailyApr")}
                    feeLabel={tApr("fees")}
                    emissionLabel={tApr("emissionShort")}
                    unavailableLabel={unavailableLabel}
                    locale={i18n.language}
                  />
                  <p className="apr-disclosure">{tApr("disclosure")}</p>
                </GovernanceAPRHistoryPanel>
              </GovernanceAPRHistoryTooltipContent>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </GovernanceAPRBreakdownWrapper>
  );
};

export default GovernanceAPRBreakdown;
