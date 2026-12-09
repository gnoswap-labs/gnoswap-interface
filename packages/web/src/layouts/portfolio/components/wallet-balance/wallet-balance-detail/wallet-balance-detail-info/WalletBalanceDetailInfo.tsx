import BigNumber from "bignumber.js";
import React, { useEffect, useMemo, useRef, useState } from "react";

import IconInfo from "@components/common/icons/IconInfo";
import Tooltip from "@components/common/tooltip/Tooltip";
import { pulseSkeletonStyle } from "@constants/skeleton.constant";
import type { DEVICE_TYPE } from "@styles/media";

import {
  WalletBalanceDetailInfoTooltipContent,
  WalletBalanceDetailInfoWrapper,
} from "./WalletBalanceDetailInfo.styles";
import { formatOtherPrice } from "@utils/new-number-utils";

interface WalletBalanceDetailInfoProps {
  title: string;
  tooltip?: string;
  value: string;
  valueTooltip?: React.ReactNode;
  interactiveValueTooltip?: boolean;
  /** Lets keyboard users tab from the amount into interactive tooltip content. */
  focusableValueTooltip?: boolean;
  /** Opens the value tooltip whenever the value changes. */
  valueTooltipOpenRequest?: number;
  valueTooltipReady?: boolean;
  valueTooltipActive?: boolean;
  valueTooltipScope?: string;
  onValueTooltipInteractionChange?: (active: boolean) => void;
  button?: React.ReactNode;
  loading: boolean;
  className?: string;
  breakpoint: DEVICE_TYPE;
  connected: boolean;
  isSwitchNetwork: boolean;
  isClaimableAll?: boolean;
}

const WalletBalanceDetailInfo: React.FC<WalletBalanceDetailInfoProps> = ({
  title,
  tooltip,
  value,
  valueTooltip,
  interactiveValueTooltip = false,
  focusableValueTooltip = false,
  valueTooltipOpenRequest,
  valueTooltipReady = true,
  valueTooltipActive,
  valueTooltipScope,
  onValueTooltipInteractionChange,
  button,
  loading,
  className,
}) => {
  const hovered = useRef(false);
  const focused = useRef(false);
  // Only an already shown tooltip may rely on safePolygon after leaving its amount.
  const [openTooltipScope, setOpenTooltipScope] = useState<string | null>(null);
  const valueTooltipOpen = openTooltipScope === (valueTooltipScope ?? "") && valueTooltipReady;

  const displayValue = useMemo(() => {
    if (value === "-") return "-";
    if (!value || BigNumber(value).isZero()) {
      return "$0";
    }
    if (BigNumber(value).isLessThan(0.01)) {
      return "<$0.01";
    }
    return formatOtherPrice(value, { isKMB: false });
  }, [value]);
  const compactValue = useMemo(() => value ? formatOtherPrice(value, { isKMB: true }) : displayValue, [value, displayValue]);
  const canCompact = !loading && displayValue !== compactValue;
  const amountSlot = useRef<HTMLDivElement>(null);
  const fullAmount = useRef<HTMLSpanElement>(null);
  const [needsCompact, setNeedsCompact] = useState(false);
  useEffect(() => {
    const slot = amountSlot.current;
    const measure = fullAmount.current;
    if (!slot || !measure || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setNeedsCompact(measure.getBoundingClientRect().width > slot.getBoundingClientRect().width);
    });
    observer.observe(slot);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [canCompact]);

  const compact = canCompact && needsCompact;
  const amountTooltip = compact ? (
    <>
      <WalletBalanceDetailInfoTooltipContent>{displayValue}</WalletBalanceDetailInfoTooltipContent>
      {valueTooltip}
    </>
  ) : valueTooltip;

  return (
    <WalletBalanceDetailInfoWrapper className={className}>
      <div className="wallet-detail-left-side">
        <div className="title-wrapper">
          <span className="title">{title}</span>
          {tooltip !== undefined && <WalletBalanceDetailInfoTooltip tooltip={tooltip} />}
        </div>
        <div className="value-wrapper">
          {loading ? (
            <div className="value loading">
              <span css={pulseSkeletonStyle({ h: 20, w: "120px" })} />
            </div>
          ) : (
            <div className="amount-slot" ref={amountSlot}>
              {canCompact && (
                <span className="value-measure" ref={fullAmount} data-value={displayValue} aria-hidden />
              )}
              <Tooltip
                placement="top"
                forcedClose={!amountTooltip || !valueTooltipReady || (valueTooltipActive === false && !valueTooltipOpen)}
                onChangeOpen={open => setOpenTooltipScope(open ? valueTooltipScope ?? "" : null)}
                FloatingContent={amountTooltip}
                scroll={!interactiveValueTooltip}
                interactive={interactiveValueTooltip || compact}
                focusableContent={focusableValueTooltip}
                openRequest={valueTooltipOpenRequest}
              >
                <span
                  className={`value ${amountTooltip ? "has-tooltip" : ""}`}
                  tabIndex={amountTooltip && (interactiveValueTooltip || compact) ? 0 : undefined}
                  onMouseEnter={() => {
                    hovered.current = true;
                    onValueTooltipInteractionChange?.(true);
                  }}
                  onMouseLeave={() => {
                    hovered.current = false;
                    onValueTooltipInteractionChange?.(focused.current);
                  }}
                  onFocus={() => {
                    focused.current = true;
                    onValueTooltipInteractionChange?.(true);
                  }}
                  onBlur={() => {
                    focused.current = false;
                    onValueTooltipInteractionChange?.(hovered.current);
                  }}
                >
                  {compact ? compactValue : displayValue}
                </span>
              </Tooltip>
            </div>
          )}
          {button && <div className="button-wrapper">{button}</div>}
        </div>
      </div>
    </WalletBalanceDetailInfoWrapper>
  );
};

export const WalletBalanceDetailInfoTooltip: React.FC<{ tooltip: string }> = ({ tooltip }) => {
  const TooltipFloatingContent = (
    <WalletBalanceDetailInfoTooltipContent>{tooltip}</WalletBalanceDetailInfoTooltipContent>
  );

  return (
    <Tooltip placement="top" FloatingContent={TooltipFloatingContent}>
      <IconInfo />
    </Tooltip>
  );
};

export default WalletBalanceDetailInfo;
