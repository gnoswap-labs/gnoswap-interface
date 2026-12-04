import { useTheme } from "@emotion/react";
import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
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
  const handleClose: HandleClose = context => {
    const onMouseMove = base(context);
    return event => {
      const { domReference, floating } = context.elements;
      if (domReference && floating) {
        const ref = domReference.getBoundingClientRect();
        const rect = floating.getBoundingClientRect();
        const { clientX: cx, clientY: cy } = event;
        const side = context.placement.split("-")[0];
        const { x, y } = context;
        const leftFromOppositeSide =
          (side === "top" && y >= ref.bottom - 1) ||
          (side === "bottom" && y <= ref.top + 1) ||
          (side === "left" && x >= ref.right - 1) ||
          (side === "right" && x <= ref.left + 1);
        const inTrough =
          !leftFromOppositeSide &&
          ((side === "top" && cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= ref.top + 1) ||
            (side === "bottom" && cx >= rect.left && cx <= rect.right && cy >= ref.bottom - 1 && cy <= rect.bottom) ||
            (side === "left" && cx >= rect.left && cx <= ref.left + 1 && cy >= rect.top && cy <= rect.bottom) ||
            (side === "right" && cx >= ref.right - 1 && cx <= rect.right && cy >= rect.top && cy <= rect.bottom));
        if (inTrough) return;
      }
      onMouseMove(event);
    };
  };
  handleClose.__options = base.__options;
  return handleClose;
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
        {showTooltip && (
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
        )}
      </FloatingPortal>
    </>
  );
};

export default Tooltip;
