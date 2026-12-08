import styled from "@emotion/styled";
import { select } from "d3-selection";

import { ThemeColorType } from "@styles/ThemeTypes";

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
  colors: LiquidityBarColors,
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
    draw(y, height, colors.neutral);
    return;
  }

  // Stack within the existing visible height, including bars raised to the minimum pixel height.
  const tokenAHeight = tokenAValueShare * height;
  const tokenBHeight = height - tokenAHeight;
  if (tokenBHeight > 0) draw(y, tokenBHeight, colors.tokenB);
  if (tokenAHeight > 0) draw(y + tokenBHeight, tokenAHeight, colors.tokenA);
}
