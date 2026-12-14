import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { select } from "d3-selection";

import { ThemeKeys } from "@styles/ThemeTypes";

import { drawLiquidityBar, getLiquidityBarFills, LiquidityBarGradients } from "../LiquidityBar";
import { ReservedBin } from "../PoolGraph.types";
import { PoolGraphSVGContainer } from "./PoolGraphSVG.styles";
import { useTheme } from "@emotion/react";

const MIN_VISIBLE_BAR_HEIGHT = 3;

const getVisibleBarDimensions = (scaleYComputation: number, boundsHeight: number) => {
  const rawHeight = Math.max(0, boundsHeight - scaleYComputation);
  const visibleHeight = rawHeight > 0 ? Math.max(rawHeight, MIN_VISIBLE_BAR_HEIGHT) : 0;

  return {
    y: boundsHeight - visibleHeight,
    height: visibleHeight,
  };
};

interface PoolGraphSVGProps {
  graphId: string;
  width: number;
  height: number;
  margin?: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  currentTick?: number | null;
  reservedBins: ReservedBin[];
  binSpacing: number;
  isReversed: boolean;
  isPosition: boolean;
  disabled?: boolean;
  themeKey: ThemeKeys;
  scaleX: (value: number) => number;
  scaleY: (value: number) => number;
  d3Position: {
    minX: number;
    maxX: number;
  };
  currentTickRelative: number | null;
  disableBlackBars?: boolean;
  onMouseEnter?: (event: React.MouseEvent | React.TouchEvent) => void;
  onMouseLeave?: (event: React.MouseEvent) => void;
  onTouchStart?: (event: React.TouchEvent) => void;
  onMouseMove: (event: MouseEvent) => void;
  onMouseOut: () => void;
}

const PoolGraphSVG = forwardRef<SVGSVGElement, PoolGraphSVGProps>(
  (
    {
      graphId,
      width,
      height,
      margin = {
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
      },
      currentTick,
      currentTickRelative,
      binSpacing,
      reservedBins,
      themeKey,
      isReversed,
      isPosition,
      disabled,
      scaleX,
      scaleY,
      d3Position,
      onMouseEnter,
      onMouseLeave,
      onTouchStart,
      onMouseMove,
      onMouseOut,
      disableBlackBars,
    },
    forwardedRef,
  ) => {
    const theme = useTheme();

    const svgRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(forwardedRef, () => svgRef.current as SVGSVGElement);

    const chartRef = useRef(null);

    const boundsWidth = width - margin.right - margin.left;
    const boundsHeight = height - margin.top - margin.bottom;

    // Keep the domain prop in the dependency graph so D3 redraws if bounds change without a segment identity change.
    const { minX, maxX } = d3Position;

    const hasCurrentTick = useMemo(() => currentTick != null, [currentTick]);

    const currentTickPosition = useMemo(() => {
      // centred if reservedBins is empty or currentTickRelative is not present
      if (reservedBins.length === 0 || currentTickRelative == null) {
        return boundsWidth / 2;
      }

      // Use calculated position in normal case
      return scaleX(currentTickRelative);
    }, [boundsWidth, currentTickRelative, scaleX, reservedBins.length]);

    /** Update Chart by data */
    function updateChart() {
      const fills = getLiquidityBarFills(theme.color, graphId);
      const showPosition = isPosition && !disableBlackBars;

      // Create a chart bar.
      const rects = select(chartRef.current);

      // D3 - Draw reservedBins as bars
      rects.selectAll(".bin-wrapper").remove();
      if (!disabled && reservedBins.length > 0) {
        rects
          .selectAll("rects")
          .data(reservedBins)
          .enter()
          .append("g")
          .attr("class", "bin-wrapper")
          .attr("id", (bin: ReservedBin) => `pool-graph-bin-${graphId}-${bin.index}`)
          .each(function (this: SVGGElement, bin: ReservedBin) {
            const binX = scaleX(bin.minTick);
            const binWidth = Math.max(0.5, scaleX(bin.maxTick) - binX);
            const barWidth = Math.max(0, binWidth - 0.5);
            const { y, height } = getVisibleBarDimensions(scaleY(bin.reserveTokenMap), boundsHeight);

            select(this)
              .append("rect")
              .style("fill", "transparent")
              .attr("class", "bin-inner")
              .style("stroke-width", "0")
              .attr("x", binX)
              .attr("width", binWidth)
              .attr("y", y)
              .attr("height", height);

            drawLiquidityBar(
              this,
              binX + 1,
              barWidth,
              y,
              height,
              showPosition ? undefined : bin.tokenAValueShare,
              fills,
              "bin-inner",
            );

            if (showPosition && bin.isPositionActive && bin.positionReserveTokenMap > 0) {
              const position = getVisibleBarDimensions(scaleY(bin.positionReserveTokenMap), boundsHeight);
              drawLiquidityBar(
                this,
                binX + 1,
                barWidth,
                position.y,
                position.height,
                bin.positionTokenAValueShare,
                fills,
                "bin-position-overlay",
              );
            }
          });
      }

      // D3 - Draw Current tick (middle line)
      rects.select("line").remove();
      if (hasCurrentTick && rects.select("line").empty()) {
        rects
          .append("line")
          .attr("x1", currentTickPosition)
          .attr("x2", currentTickPosition)
          .attr("y1", 0)
          .attr("y2", boundsHeight)
          .attr("stroke-dasharray", 3)
          .attr("stroke", `${themeKey === "dark" ? "#E0E8F4" : "#596782"}`)
          .attr("stroke-width", 1);
      }
    }

    useEffect(() => {
      //  D3 - Draw bin and define interaction
      if (!svgRef?.current) return;

      const svgElement = select(svgRef?.current)
        .attr("width", width)
        .attr("height", height)
        .attr("viewBox", [0, 0, width, height])
        .attr("style", "max-width: 100%; height: auto;")
        .on("mousemove", onMouseMove)
        .on("mouseout", onMouseOut);

      svgElement.selectAll("defs.clip-def").remove();

      const defs = svgElement.append("defs").attr("class", "clip-def");

      defs
        .append("clipPath")
        .attr("id", `clip-${graphId}`)
        .append("rect")
        .attr("width", width)
        .attr("height", height)
        .attr("x", margin.left)
        .attr("y", margin.top);

      const rects = select(chartRef.current);
      rects.attr("clip-path", `url(#clip-${graphId})`);

      if (!!width && !!height && !!chartRef.current) {
        updateChart();
      }
    }, [
      width,
      height,
      reservedBins,
      svgRef?.current,
      chartRef?.current,
      onMouseMove,
      theme,
      scaleX,
      scaleY,
      currentTickPosition,
      disableBlackBars,
      disabled,
      isPosition,
      minX,
      maxX,
      binSpacing,
      isReversed,
    ]);

    return (
      <PoolGraphSVGContainer
        ref={svgRef}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onTouchStart={onTouchStart}
      >
        <defs>
          <LiquidityBarGradients color={theme.color} graphId={graphId} themeKey={themeKey} />
        </defs>
        <g
          ref={chartRef}
          width={boundsWidth}
          height={boundsHeight}
          transform={`translate(${[margin.left, margin.top].join(",")})`}
        />
      </PoolGraphSVGContainer>
    );
  },
);

PoolGraphSVG.displayName = "PoolGraphSVG";
export default PoolGraphSVG;
