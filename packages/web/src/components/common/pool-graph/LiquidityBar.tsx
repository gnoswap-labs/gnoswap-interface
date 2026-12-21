import styled from "@emotion/styled";
import { select } from "d3-selection";

import { ThemeColorType, ThemeKeys } from "@styles/ThemeTypes";

interface LiquidityBarColors {
  tokenA: string;
  tokenB: string;
  neutral: string;
}

export const getLiquidityBarColors = (color: ThemeColorType): LiquidityBarColors => ({
  tokenA: color.chartCandleDown,
  tokenB: color.chartCandleUp,
  neutral: color.background05,
});

const getLiquidityBarGradientId = (graphId: string, token: "tokenA" | "tokenB") => `liquidity-bar-${graphId}-${token}`;

export const getLiquidityBarFills = (color: ThemeColorType, graphId: string): LiquidityBarColors => ({
  tokenA: `url(#${getLiquidityBarGradientId(graphId, "tokenA")})`,
  tokenB: `url(#${getLiquidityBarGradientId(graphId, "tokenB")})`,
  neutral: color.background05,
});

export function LiquidityBarGradients({
  color,
  graphId,
  themeKey,
}: {
  color: ThemeColorType;
  graphId: string;
  themeKey: ThemeKeys;
}) {
  const colors = getLiquidityBarColors(color);
  const dark = themeKey === "dark";
  return (
    <>
      {(["tokenA", "tokenB"] as const).map(token => (
        <linearGradient key={token} id={getLiquidityBarGradientId(graphId, token)} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={colors[token]} stopOpacity={dark ? 0.7 : 1} />
          <stop offset="100%" stopColor={colors[token]} stopOpacity={dark ? 0.14 : 0.2} />
        </linearGradient>
      ))}
    </>
  );
}

const Legend = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-bottom: 6px;
  color: ${({ theme }) => theme.color.text02};
  font-size: 12px;
  line-height: 16px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    overflow-wrap: anywhere;
  }

  i {
    flex: 0 0 8px;
    height: 8px;
    border-radius: 2px;
  }
`;

export function LiquidityBarLegend({
  tokenA,
  tokenB,
  colors,
}: {
  tokenA: string;
  tokenB: string;
  colors: LiquidityBarColors;
}) {
  return (
    <Legend>
      <span>
        <i aria-hidden="true" style={{ backgroundColor: colors.tokenB }} />
        {tokenB}
      </span>
      <span>
        <i aria-hidden="true" style={{ backgroundColor: colors.tokenA }} />
        {tokenA}
      </span>
    </Legend>
  );
}

export function drawLiquidityBar(
  group: SVGGElement,
  x: number,
  width: number,
  y: number,
  height: number,
  tokenAValueShare: number | undefined,
  fills: LiquidityBarColors,
  className: string,
) {
  if (height <= 0 || width <= 0) return;

  const bar = select(group);
  const draw = (top: number, size: number, fill: string) => {
    bar
      .append("rect")
      .attr("class", className)
      .attr("x", x)
      .attr("width", width)
      .attr("y", top)
      .attr("height", size)
      .style("fill", fill)
      .style("stroke-width", "0");
  };

  if (tokenAValueShare === undefined) {
    draw(y, height, fills.neutral);
    return;
  }

  // Stack within the existing visible height, including bars raised to the minimum pixel height.
  const tokenAHeight = tokenAValueShare * height;
  const tokenBHeight = height - tokenAHeight;
  if (tokenBHeight > 0) draw(y, tokenBHeight, fills.tokenB);
  if (tokenAHeight > 0) draw(y + tokenBHeight, tokenAHeight, fills.tokenA);
}
