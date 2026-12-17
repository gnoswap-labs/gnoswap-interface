import { MAX_TICK, MIN_TICK } from "@constants/swap.constant";
import { PoolLiquiditySegmentModel, PoolLiquidityTickModel } from "@models/pool/pool-liquidity-model";
import { TokenModel } from "@models/token/token-model";
import { buildPoolLiquiditySegments } from "@utils/pool-liquidity-utils";

import {
  createPoolSelectionGraphBins,
  getPoolSelectionGraphEmptyTickWindow,
  getPoolSelectionGraphTooltipTick,
  normalizePoolSelectionGraphPriceRange,
} from "./PoolSelectionGraph.utils";

const makeToken = (symbol: string, decimals: number): TokenModel => ({
  path: `gno.land/r/demo/${symbol.toLowerCase()}`,
  type: "GRC20",
  chainId: "test-chain",
  name: symbol,
  symbol,
  displaySymbol: symbol,
  decimals,
  logoURI: "",
  createdAt: "",
  priceID: symbol,
});

const tokenA = makeToken("USDC", 6);
const tokenB = makeToken("GNOT", 18);

const segment = (minTick: number, maxTick: number): PoolLiquiditySegmentModel => ({
  minTick,
  maxTick,
  amountMinTick: minTick,
  amountMaxTick: maxTick,
  displayMinTick: minTick,
  displayMaxTick: maxTick,
  liquidity: "1000000",
  graphHeightRatio: "0.5",
  currentTickRelation: "inside",
  isDisplayInverted: false,
  tokenAAmount: { rawAmount: "1000000", displayAmount: "1" },
  tokenBAmount: { rawAmount: "2000000000000000000", displayAmount: "2" },
  tokenAValueShare: 0.25,
});

describe("createPoolSelectionGraphBins", () => {
  it("uses each bin's min tick for tooltip prices at the current-price boundary", () => {
    expect(getPoolSelectionGraphTooltipTick({ minTick: 6_931, maxTick: 6_932 })).toBe(6_931);
    expect(getPoolSelectionGraphTooltipTick({ minTick: 6_932, maxTick: 6_933 })).toBe(6_932);
    expect(getPoolSelectionGraphTooltipTick({ minTick: 6_930, maxTick: 6_931 })).toBe(6_930);
  });

  it("keeps the full tick-derived segment range without centered slicing", () => {
    const liquiditySegments = Array.from({ length: 60 }, (_, index) => segment(index * 10, index * 10 + 10));

    const bins = createPoolSelectionGraphBins(liquiditySegments);

    expect(bins.length).toBe(60);
    expect(bins[0].minTick).toBe(0);
    expect(bins[59].maxTick).toBe(600);
  });

  it("returns an empty graph-safe bin list for empty tick data", () => {
    expect(createPoolSelectionGraphBins([])).toEqual([]);
  });

  it("uses decimal-normalized graphHeightRatio from liquidity segments", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "1000000" },
      { tick: 10, liquidityNet: "999999999999000000" },
      { tick: 20, liquidityNet: "-1000000000000000000" },
    ];
    const liquiditySegments = buildPoolLiquiditySegments(ticks, {
      currentTick: 5,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
    });

    const bins = createPoolSelectionGraphBins(liquiditySegments);

    expect(bins.map(bin => bin.height)).toEqual([9.98549e-13, 1]);
    expect(bins.map(bin => bin.reserveTokenA)).toEqual([0.000249, 499600184.935518]);
    expect(bins.map(bin => bin.reserveTokenB)).toEqual([2.5e-16, 0]);
  });

  it("preserves inverse-display mapping without horizontal shift state", () => {
    const bins = createPoolSelectionGraphBins([segment(0, 10), segment(10, 20)], true);

    expect(bins.map(bin => [bin.minTick, bin.maxTick, bin.reserveTokenA, bin.reserveTokenB])).toEqual([
      [-20, -10, 2, 1],
      [-10, 0, 2, 1],
    ]);
  });

  it("keeps the value share tied to the pool token when the price axis is flipped", () => {
    const segments = [segment(0, 10), { ...segment(10, 20), tokenAValueShare: 1 }];

    expect(createPoolSelectionGraphBins(segments).map(bin => bin.tokenAValueShare)).toEqual([0.25, 1]);
    expect(createPoolSelectionGraphBins(segments, true).map(bin => bin.tokenAValueShare)).toEqual([1, 0.25]);
  });
});

describe("getPoolSelectionGraphEmptyTickWindow", () => {
  it("centers empty create-pool graphs around the current tick instead of the full protocol range", () => {
    const tickWindow = getPoolSelectionGraphEmptyTickWindow({
      currentTick: 0,
      visibleTickRange: 18_240,
      minTick: MIN_TICK,
      maxTick: MAX_TICK,
    });

    expect(tickWindow).toEqual({ minTick: -9_120, maxTick: 9_120 });
  });

  it("keeps selected create-pool range visible when it fits the requested zoom range", () => {
    const tickWindow = getPoolSelectionGraphEmptyTickWindow({
      currentTick: 0,
      visibleTickRange: 18_240,
      minTick: MIN_TICK,
      maxTick: MAX_TICK,
      selectedMinTick: -7_000,
      selectedMaxTick: 7_000,
    });

    expect(tickWindow).toEqual({ minTick: -9_120, maxTick: 9_120 });
  });

  it("keeps zoom changes effective when the selected range is wider than the visible range", () => {
    const tickWindow = getPoolSelectionGraphEmptyTickWindow({
      currentTick: 0,
      visibleTickRange: 3_960,
      minTick: MIN_TICK,
      maxTick: MAX_TICK,
      selectedMinTick: -7_000,
      selectedMaxTick: 7_000,
    });

    expect(tickWindow).toEqual({ minTick: -1_980, maxTick: 1_980 });
  });

  it("shifts the visible window to keep an off-center selected range visible when possible", () => {
    const tickWindow = getPoolSelectionGraphEmptyTickWindow({
      currentTick: 0,
      visibleTickRange: 18_240,
      minTick: MIN_TICK,
      maxTick: MAX_TICK,
      selectedMinTick: -12_000,
      selectedMaxTick: 2_000,
    });

    expect(tickWindow).toEqual({ minTick: -12_000, maxTick: 6_240 });
  });

  it("uses the full protocol range only when the requested visible range covers it", () => {
    const tickWindow = getPoolSelectionGraphEmptyTickWindow({
      currentTick: 0,
      visibleTickRange: MAX_TICK - MIN_TICK,
      minTick: MIN_TICK,
      maxTick: MAX_TICK,
    });

    expect(tickWindow).toEqual({ minTick: MIN_TICK, maxTick: MAX_TICK });
  });
});

describe("normalizePoolSelectionGraphPriceRange", () => {
  it("keeps an ordered range below the current price unchanged", () => {
    expect(normalizePoolSelectionGraphPriceRange(0.5, 0.8)).toEqual({ minPrice: 0.5, maxPrice: 0.8 });
  });

  it("normalizes crossed brush prices into min and max order", () => {
    expect(normalizePoolSelectionGraphPriceRange(2.1, 0.7)).toEqual({ minPrice: 0.7, maxPrice: 2.1 });
  });

  it("preserves boundary sentinel values while ordering the range", () => {
    expect(normalizePoolSelectionGraphPriceRange(3, 0)).toEqual({ minPrice: 0, maxPrice: 3 });
  });
});
