import { useTheme } from "@emotion/react";
import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useMergeRefs,
  useRole,
  type HandleClose,
  type Placement,
} from "@floating-ui/react";
import { useAtomValue } from "jotai";
import React, { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { useWindowSize } from "@hooks/common/use-window-size";

import { ThemeState } from "@states/index";
import { Z_INDEX } from "@styles/zIndex";

import { BaseTooltipWrapper, Content } from "./Tooltip.styles";

// floating-ui 0.26+ limits the safePolygon trough to the narrower of the reference and
// floating elements. Keep the previous full-width trough so the pointer can reach a wider
// floating panel without leaving the safe area.
function wideTroughSafePolygon(): HandleClose {
  const base = safePolygon({ buffer: -Infinity, requireIntent: false });
  return context => {
    const onMouseMove = base(context);
    return event => {
      const { domReference, floating } = context.elements;
      if (domReference && floating) {
        const ref = domReference.getBoundingClientRect();
        const rect = floating.getBoundingClientRect();
        const { clientX: cx, clientY: cy } = event;
        const side = context.placement.split("-")[0];
        const { x, y } = context;
        // Leaving from the opposite side must still close, even when the rects overlap.
        const leftFromOppositeSide =
          (side === "top" && y >= ref.bottom - 1) ||
          (side === "bottom" && y <= ref.top + 1) ||
          (side === "left" && x >= ref.right - 1) ||
          (side === "right" && x <= ref.left + 1);
        const inTrough =
          !leftFromOppositeSide &&
          (side === "top" || side === "bottom"
            ? cx >= rect.left &&
              cx <= rect.right &&
              cy >= Math.min(rect.top, ref.bottom - 1) &&
              cy <= Math.max(rect.bottom, ref.top + 1)
            : cy >= rect.top &&
              cy <= rect.bottom &&
              cx >= Math.min(rect.left, ref.right - 1) &&
              cx <= Math.max(rect.right, ref.left + 1));
        if (inTrough) return;
      }
      onMouseMove(event);
    };
  };
}

function useTooltip({ placement }: { placement: Placement }) {
  const [open, setOpen] = useState(false);
  const arrowRef = useRef(null);

  const { isMobile } = useWindowSize();

  const data = useFloating({
    placement,
    open,
    onOpenChange: setOpen,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(20),
      flip({
        fallbackAxisSideDirection: "start",
        fallbackPlacements: isMobile ? ["top", "bottom"] : undefined,
      }),
      shift({
        mainAxis: true,
        crossAxis: !isMobile,
      }),
      arrow({
        element: arrowRef,
      }),
    ],
  });

  const context = data.context;

  const hover = useHover(context, {
    enabled: true,
    handleClose: wideTroughSafePolygon(),
  });
  const focus = useFocus(context, {
    enabled: true,
  });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "tooltip" });

  const interactions = useInteractions([hover, focus, dismiss, role]);

  return useMemo(
    () => ({
      open,
      setOpen,
      arrowRef,
      ...interactions,
      ...data,
    }),
    [open, setOpen, interactions, data],
  );
}
interface TooltipProps {
  placement: Placement;
  FloatingContent: React.ReactNode;
  width?: CSSProperties["width"];
  floatClassName?: string;
  className?: string;
  forcedOpen?: boolean;
  forcedClose?: boolean;
  scroll?: boolean;
  useBasicZIndex?: boolean;
  onChangeOpen?: (open: boolean) => void;
  interactive?: boolean;
  /** Opens the tooltip whenever the value changes; hover, focus, and dismissal still close it. */
  openRequest?: number;
  /** Puts interactive content in the tab order right after the reference. */
  focusableContent?: boolean;
}

const Tooltip: React.FC<React.PropsWithChildren<TooltipProps>> = ({
  children,
  placement,
  FloatingContent,
  width,
  floatClassName,
  className,
  forcedOpen = false,
  forcedClose = false,
  scroll = false,
  useBasicZIndex = false,
  onChangeOpen = undefined,
  interactive = false,
  openRequest,
  focusableContent = false,
}) => {
  const theme = useTheme();
  const themeKey = useAtomValue(ThemeState.themeKey);
  const { open, refs, strategy, x, y, context, arrowRef, getReferenceProps, getFloatingProps } = useTooltip({
    placement,
  });
  const childrenRef = useMergeRefs([refs.setReference]);
  const floatingRef = useMergeRefs([refs.setFloating]);
  const contentRef = useRef<HTMLDivElement>(null);

  const showTooltip = forcedOpen || (open && !forcedClose);
  const showTooltipRef = useRef(showTooltip);

  const zIndex = useBasicZIndex ? Z_INDEX.tooltip : Z_INDEX.modalTooltip;

  const handledOpenRequest = useRef(openRequest);
  useEffect(() => {
    if (openRequest === handledOpenRequest.current) return;
    handledOpenRequest.current = openRequest;
    context.onOpenChange(true);
  }, [openRequest, context]);

  // trigger callback
  useEffect(() => {
    if (onChangeOpen && showTooltipRef.current !== showTooltip) {
      showTooltipRef.current = showTooltip;
      onChangeOpen(showTooltip);
    }
  }, [onChangeOpen, showTooltip]);

  // handle listner
  useEffect(() => {
    // disable auto hide scrollbar
    // let timeout: NodeJS.Timeout;
    // function showScrollEventListener(this: HTMLElement) {
    //   this.classList.add("show-scroll");
    //   clearTimeout(timeout);
    //   timeout = setTimeout(() => {
    //     this.classList.remove("show-scroll");
    //   }, 1000);
    // }

    function lockScroll() {
      document.body.style.overflow = "hidden";
    }

    function unlockScroll() {
      document.body.style.overflow = "";
    }

    const scrollContainer = contentRef.current;

    if (scrollContainer) {
      // scrollContainer.addEventListener("scroll", showScrollEventListener);
      scrollContainer.addEventListener("mouseover", lockScroll);
      scrollContainer.addEventListener("mouseout", unlockScroll);
    }

    return () => {
      if (scrollContainer) {
        // scrollContainer.removeEventListener("scroll", showScrollEventListener);
        scrollContainer.removeEventListener("mouseover", lockScroll);
        scrollContainer.removeEventListener("mouseout", unlockScroll);
      }
    };
  }, [showTooltip]);

  const floatingElement = showTooltip ? (
    <div
      ref={floatingRef}
      {...(interactive ? getFloatingProps() : {})}
      style={{
        position: strategy,
        top: y ?? 0,
        left: x ?? 0,
        visibility: x == null ? "hidden" : "visible",
        zIndex: zIndex,
      }}
      className={floatClassName}
    >
      <FloatingArrow
        ref={arrowRef}
        context={context}
        fill={theme.color.background02}
        width={20}
        height={14}
        tipRadius={4}
      />
      <Content themeKey={themeKey} ref={contentRef} className={`${scroll ? "use-scroll show-scroll" : ""}`}>
        {FloatingContent}
      </Content>
    </div>
  ) : null;

  return (
    <>
      <BaseTooltipWrapper
        ref={childrenRef}
        {...(interactive ? getReferenceProps() : {})}
        data-state={open && forcedClose ? "open" : "closed"}
        style={{
          display: "flex",
          width: width && width,
        }}
        className={`base-tooltip-wrapper ${className}`}
      >
        {children}
      </BaseTooltipWrapper>
      <FloatingPortal>
        {floatingElement && interactive && focusableContent ? (
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            {floatingElement}
          </FloatingFocusManager>
        ) : (
          floatingElement
        )}
      </FloatingPortal>
    </>
  );
};

export default Tooltip;
