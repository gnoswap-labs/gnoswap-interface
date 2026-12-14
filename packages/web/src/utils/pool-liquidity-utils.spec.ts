import BigNumber from "bignumber.js";
import { LIQUIDITY_GRAPH_BIN_COUNT, LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES } from "@constants/graph.constant";
import { MAX_TICK, MIN_TICK } from "@constants/swap.constant";
import {
  PoolLiquiditySegmentBuildOptions,
  PoolLiquiditySegmentModel,
  PoolLiquidityTickModel,
} from "@models/pool/pool-liquidity-model";
import { TokenModel } from "@models/token/token-model";
import { getAmountsForLiquidity } from "./liquidity-utils";
import { tickToSqrtPriceX96 } from "./math.utils";
import {
  buildPoolLiquiditySegments,
  createPoolLiquiditySegmentMemo,
  derivePoolLiquidityTokenAmounts,
  getLiquidityTokenAValueShare,
} from "./pool-liquidity-utils";

declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void): void;
declare function expect(
  actual: unknown,
): {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toMatchObject(expected: unknown): void;
  toBeLessThan(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
  toBeGreaterThan(expected: number): void;
  toThrow(expected: string): void;
};

const makeToken = (symbol: string, decimals: number, pathSuffix = symbol.toLowerCase()): TokenModel => ({
  path: `gno.land/r/demo/${pathSuffix}`,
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

const segment = (
  minTick: number,
  maxTick: number,
  liquidity: string,
  overrides: Partial<PoolLiquiditySegmentModel> = {},
): PoolLiquiditySegmentModel => ({
  minTick,
  maxTick,
  amountMinTick: minTick,
  amountMaxTick: maxTick,
  displayMinTick: minTick,
  displayMaxTick: maxTick,
  liquidity,
  graphHeightRatio: "1",
  currentTickRelation: "outside-below",
  isDisplayInverted: false,
  ...overrides,
});

const hugeLiquidity = "340282366920938463463374607431768211456";

const graphHeightRatio = (segment: PoolLiquiditySegmentModel): number => Number(segment.graphHeightRatio);

const getRawAmount = (segment: PoolLiquiditySegmentModel, key: "tokenAAmount" | "tokenBAmount"): bigint => {
  const rawAmount = segment[key]?.rawAmount;

  if (!rawAmount) {
    throw new Error(`Expected ${key} to be present on segment [${segment.minTick}, ${segment.maxTick})`);
  }

  return BigInt(rawAmount);
};

const sumRawAmounts = (segments: PoolLiquiditySegmentModel[], key: "tokenAAmount" | "tokenBAmount"): string =>
  segments
    .map(segment => getRawAmount(segment, key))
    .reduce((total, rawAmount) => total + rawAmount, 0n)
    .toString();

const absBigInt = (value: bigint): bigint => (value < 0n ? -value : value);

const getVisibleTickWindow = (currentTick: number, visibleTickRange: number): { minTick: number; maxTick: number } => {
  const fullTickRange = MAX_TICK - MIN_TICK;
  const normalizedRange = Math.min(fullTickRange, Math.max(1, Math.trunc(visibleTickRange)));

  if (normalizedRange >= fullTickRange) {
    return { minTick: MIN_TICK, maxTick: MAX_TICK };
  }

  let minTick = currentTick - Math.floor(normalizedRange / 2);
  let maxTick = minTick + normalizedRange;

  if (minTick < MIN_TICK) {
    minTick = MIN_TICK;
    maxTick = minTick + normalizedRange;
  }

  if (maxTick > MAX_TICK) {
    maxTick = MAX_TICK;
    minTick = maxTick - normalizedRange;
  }

  return { minTick, maxTick };
};

const sumClippedRawAmounts = (
  segments: PoolLiquiditySegmentModel[],
  key: "tokenAAmount" | "tokenBAmount",
  options: Required<Pick<PoolLiquiditySegmentBuildOptions, "currentTick" | "tokenA" | "tokenB">> & {
    minTick: number;
    maxTick: number;
  },
): string =>
  segments
    .map(segment => {
      const minTick = Math.max(segment.minTick, options.minTick);
      const maxTick = Math.min(segment.maxTick, options.maxTick);

      if (minTick >= maxTick) {
        return 0n;
      }

      const clippedAmounts = derivePoolLiquidityTokenAmounts({
        liquidity: segment.liquidity,
        minTick,
        maxTick,
        currentTick: options.currentTick,
        tokenA: options.tokenA,
        tokenB: options.tokenB,
      });

      return BigInt(clippedAmounts[key].rawAmount);
    })
    .reduce((total, rawAmount) => total + rawAmount, 0n)
    .toString();

const expectRawAmountFloorDeficitWithin = (actual: string, expected: string, tolerance: bigint): void => {
  const actualAmount = BigInt(actual);
  const expectedAmount = BigInt(expected);

  expect(actualAmount <= expectedAmount).toBe(true);
  expect(expectedAmount - actualAmount <= tolerance).toBe(true);
};

const findSegmentContainingTick = (segments: PoolLiquiditySegmentModel[], tick: number): PoolLiquiditySegmentModel => {
  const result = segments.find(current => current.minTick <= tick && current.maxTick > tick);

  if (!result) {
    throw new Error(`Expected a segment containing tick ${tick}`);
  }

  return result;
};

describe("getLiquidityTokenAValueShare", () => {
  const amounts = (tokenA: string, tokenB: string) => ({
    tokenAAmount: { rawAmount: tokenA, displayAmount: tokenA },
    tokenBAmount: { rawAmount: tokenB, displayAmount: tokenB },
  });

  it("weights each token by its value at the current pool price, not by its amount", () => {
    expect(getLiquidityTokenAValueShare(amounts("2", "6"), BigNumber(9))).toBe(0.75);
    expect(getLiquidityTokenAValueShare(amounts("2", "6"), BigNumber(1))).toBe(0.25);
  });

  it("uses one color for single-token reserves and does not invent a split without both values", () => {
    expect(getLiquidityTokenAValueShare(amounts("2", "0"), BigNumber(0))).toBe(1);
    expect(getLiquidityTokenAValueShare(amounts("0", "6"), BigNumber(0))).toBe(0);
    expect(getLiquidityTokenAValueShare(amounts("0", "0"), BigNumber(9))).toBe(undefined);
    expect(getLiquidityTokenAValueShare(amounts("2", "6"), BigNumber(0))).toBe(undefined);
  });
});

describe("buildPoolLiquiditySegments", () => {
  it("returns an empty segment list when the pool has no initialized ticks", () => {
    expect(buildPoolLiquiditySegments([], { currentTick: 0 })).toEqual([]);
  });

  it("sorts unsorted pool tick deltas before producing full-range active-liquidity segments", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 20, liquidityNet: "-100" },
      { tick: 0, liquidityNet: "100" },
      { tick: 30, liquidityNet: "-50" },
      { tick: 10, liquidityNet: "50" },
    ];

    expect(buildPoolLiquiditySegments(ticks, { currentTick: 15 })).toEqual([
      segment(0, 10, "100", { currentTickRelation: "outside-below", graphHeightRatio: "0.666666666666666667" }),
      segment(10, 20, "150", { currentTickRelation: "inside", graphHeightRatio: "1" }),
      segment(20, 30, "50", { currentTickRelation: "outside-above", graphHeightRatio: "0.333333333333333333" }),
    ]);
  });

  it("keeps liquidity as a string-safe BigInt value for amounts above Number.MAX_SAFE_INTEGER", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -100, liquidityNet: hugeLiquidity },
      { tick: 100, liquidityNet: `-${hugeLiquidity}` },
    ];

    const expected = buildPoolLiquiditySegments(ticks, { currentTick: 0 });

    expect(expected).toEqual([segment(-100, 100, hugeLiquidity, { currentTickRelation: "inside" })]);
    expect(BigInt(expected[0].liquidity)).toBe(BigInt(hugeLiquidity));
  });

  it("accumulates negative deltas across overlapping liquidity ranges without going through Number", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "1000" },
      { tick: 10, liquidityNet: "250" },
      { tick: 20, liquidityNet: "-1000" },
      { tick: 30, liquidityNet: "-250" },
    ];

    expect(buildPoolLiquiditySegments(ticks, { currentTick: 25 })).toEqual([
      segment(0, 10, "1000", { currentTickRelation: "outside-below", graphHeightRatio: "0.8" }),
      segment(10, 20, "1250", { currentTickRelation: "outside-below", graphHeightRatio: "1" }),
      segment(20, 30, "250", { currentTickRelation: "inside", graphHeightRatio: "0.2" }),
    ]);
  });

  it("folds same-tick canceling deltas and leaves zero-liquidity gaps out of the drawable buckets", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "100" },
      { tick: 10, liquidityNet: "-100" },
      { tick: 30, liquidityNet: "200" },
      { tick: 30, liquidityNet: "-200" },
      { tick: 40, liquidityNet: "50" },
      { tick: 50, liquidityNet: "-50" },
    ];

    expect(buildPoolLiquiditySegments(ticks, { currentTick: 35 })).toEqual([
      segment(0, 10, "100", { currentTickRelation: "outside-below" }),
      segment(40, 50, "50", { currentTickRelation: "outside-above", graphHeightRatio: "0.5" }),
    ]);
  });

  it("marks the current tick relation for inside, outside, and boundary cases", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "100" },
      { tick: 10, liquidityNet: "-100" },
    ];

    expect(buildPoolLiquiditySegments(ticks, { currentTick: -1 })[0].currentTickRelation).toBe("outside-below");
    expect(buildPoolLiquiditySegments(ticks, { currentTick: 0 })[0].currentTickRelation).toBe("at-lower-boundary");
    expect(buildPoolLiquiditySegments(ticks, { currentTick: 5 })[0].currentTickRelation).toBe("inside");
    expect(buildPoolLiquiditySegments(ticks, { currentTick: 10 })[0].currentTickRelation).toBe("at-upper-boundary");
    expect(buildPoolLiquiditySegments(ticks, { currentTick: 11 })[0].currentTickRelation).toBe("outside-above");
  });

  it("preserves raw pool tick accumulation while inverting display bounds for reversed token display inputs", () => {
    const tokenA = makeToken("GNS", 6, "gns");
    const tokenB = makeToken("WUGNOT", 6, "wugnot");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -20, liquidityNet: "100" },
      { tick: 10, liquidityNet: "-100" },
    ];

    expect(
      buildPoolLiquiditySegments(ticks, {
        currentTick: 0,
        tokenA,
        tokenB,
        displayTokenAPath: tokenB.path,
        displayTokenBPath: tokenA.path,
      }),
    ).toEqual([
      segment(-20, 10, "100", {
        displayMinTick: -10,
        displayMaxTick: 20,
        currentTickRelation: "inside",
        isDisplayInverted: true,
      }),
    ]);
  });

  it("normalizes graph heights with token decimals instead of raw uToken magnitudes", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("GNOT", 18, "gnot");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "1000000" },
      { tick: 10, liquidityNet: "999999999999000000" },
      { tick: 20, liquidityNet: "-1000000000000000000" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, { currentTick: 5, tokenA, tokenB, includeTokenAmounts: true });

    expect(segments).toMatchObject([
      segment(0, 10, "1000000", {
        currentTickRelation: "inside",
        graphHeightRatio: "0.000000000000998549",
        tokenAAmount: { rawAmount: "249", displayAmount: "0.000249" },
        tokenBAmount: { rawAmount: "250", displayAmount: "0.00000000000000025" },
      }),
      segment(10, 20, "1000000000000000000", {
        currentTickRelation: "outside-above",
        graphHeightRatio: "1",
        tokenAAmount: { rawAmount: "499600184935518", displayAmount: "499600184.935518" },
        tokenBAmount: { rawAmount: "0", displayAmount: "0" },
      }),
    ]);
  });

  it("builds one-tick bins around the current tick at maximum zoom", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -10, liquidityNet: "100" },
      { tick: 10, liquidityNet: "-100" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 0,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES.length - 1],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(segments[0].minTick).toBe(-20);
    expect(segments[0].maxTick).toBe(-19);
    expect(segments[20].minTick).toBe(0);
    expect(segments[20].maxTick).toBe(1);
    expect(segments[39].minTick).toBe(19);
    expect(segments[39].maxTick).toBe(20);
    expect(segments.map(current => current.maxTick - current.minTick)).toEqual(
      Array.from({ length: LIQUIDITY_GRAPH_BIN_COUNT }, () => 1),
    );
  });

  it("builds full-range bins at minimum zoom", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: MIN_TICK, liquidityNet: "100" },
      { tick: MAX_TICK, liquidityNet: "-100" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 0,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[0],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });
    const widths = segments.map(current => current.maxTick - current.minTick);

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(segments[0].minTick).toBe(MIN_TICK);
    expect(segments[segments.length - 1].maxTick).toBe(MAX_TICK);
    expect(Array.from(new Set(widths)).sort((left, right) => left - right)).toEqual([44_363, 44_364]);
  });

  it("keeps full-range binning bounded before current tick data is available", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: MIN_TICK, liquidityNet: "100" },
      { tick: MAX_TICK, liquidityNet: "-100" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[0],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(segments[0].minTick).toBe(MIN_TICK);
    expect(segments[segments.length - 1].maxTick).toBe(MAX_TICK);
  });

  it("does not fall back to unbounded raw segments when a centered zoom lacks current tick data", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "100" },
      { tick: 10_000, liquidityNet: "-100" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES.length - 1],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    expect(segments).toEqual([]);
  });

  it("clamps the one-tick zoom window at protocol tick boundaries", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: MIN_TICK, liquidityNet: "100" },
      { tick: MAX_TICK, liquidityNet: "-100" },
    ];
    const options = {
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES.length - 1],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    };

    const lowerSegments = buildPoolLiquiditySegments(ticks, {
      currentTick: MIN_TICK + 1,
      ...options,
    });
    const upperSegments = buildPoolLiquiditySegments(ticks, {
      currentTick: MAX_TICK - 1,
      ...options,
    });

    expect(lowerSegments[0].minTick).toBe(MIN_TICK);
    expect(lowerSegments[lowerSegments.length - 1].maxTick).toBe(MIN_TICK + LIQUIDITY_GRAPH_BIN_COUNT);
    expect(upperSegments[0].minTick).toBe(MAX_TICK - LIQUIDITY_GRAPH_BIN_COUNT);
    expect(upperSegments[upperSegments.length - 1].maxTick).toBe(MAX_TICK);
  });

  it("splits sparse initialized liquidity into one-tick bins around the current tick", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "594769984314" },
      { tick: 13_860, liquidityNet: "-594769984314" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 6_932,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES.length - 1],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(segments[0]).toEqual(
      segment(6912, 6913, "594769984314", {
        currentTickRelation: "outside-below",
      }),
    );
    expect(segments[20]).toEqual(
      segment(6932, 6933, "594769984314", {
        currentTickRelation: "at-lower-boundary",
      }),
    );
    expect(segments[39]).toEqual(
      segment(6951, 6952, "594769984314", {
        currentTickRelation: "outside-above",
      }),
    );
  });

  it("keeps visual bin widths fixed while preserving liquidity that crosses inside a bucket", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "594769984314" },
      { tick: 13_860, liquidityNet: "-594769984314" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 6_932,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[3],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(segments[0].maxTick - segments[0].minTick).toBeGreaterThan(1);
    expect(segments.some(current => current.minTick === 0 || current.maxTick === 0)).toBe(false);
    expect(segments.some(current => current.minTick === 13_860 || current.maxTick === 13_860)).toBe(false);
    expect(segments[3].liquidity).toBe("0");
    expect(segments[4].liquidity).toBe("594769984314");
    expect(segments[35].liquidity).toBe("594769984314");
    expect(segments[36].liquidity).toBe("0");
  });

  it("keeps visual bin widths fixed while lowering heights to clipped amount intervals", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("USDT", 6, "usdt");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "1000000000000000000" },
      { tick: 10, liquidityNet: "-1000000000000000000" },
      { tick: 100, liquidityNet: "1000000000000000000" },
      { tick: 200, liquidityNet: "-1000000000000000000" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 150,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
      visibleTickRange: 300,
      binCount: 3,
    });

    expect(
      segments.map(current => [current.minTick, current.maxTick, current.amountMinTick, current.amountMaxTick]),
    ).toEqual([
      [0, 100, 0, 10],
      [100, 200, 100, 200],
      [200, 300, 200, 200],
    ]);
    expect(Number(segments[0].graphHeightRatio)).toBeLessThanOrEqual(0.2);
  });

  it("aggregates full active bin amounts while tooltip bounds stay on the max-liquidity slice", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("USDT", 6, "usdt");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "100000000000000000" },
      { tick: 10, liquidityNet: "900000000000000000" },
      { tick: 20, liquidityNet: "-900000000000000000" },
      { tick: 100, liquidityNet: "900000000000000000" },
      { tick: 200, liquidityNet: "-1000000000000000000" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 150,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
      visibleTickRange: 300,
      binCount: 3,
    });

    expect(
      segments.map(current => [current.minTick, current.maxTick, current.amountMinTick, current.amountMaxTick]),
    ).toEqual([
      [0, 100, 10, 20],
      [100, 200, 100, 200],
      [200, 300, 200, 200],
    ]);
    expect(segments[0].tokenAAmount).toEqual({ rawAmount: "0", displayAmount: "0" });
    expect(graphHeightRatio(segments[0])).toBeGreaterThan(0.17);
  });

  it("sums every real interval in visual bins across every zoom scale", () => {
    const tokenA = makeToken("BTC", 8, "test_btc");
    const tokenB = makeToken("USDC", 6, "test_usdc");
    const currentTick = 66_605;
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -887_220, liquidityNet: "340039809885" },
      { tick: 59_520, liquidityNet: "9447993603" },
      { tick: 73_440, liquidityNet: "-9447993603" },
      { tick: 887_220, liquidityNet: "-340039809885" },
    ];

    const rawSegments = buildPoolLiquiditySegments(ticks, {
      currentTick,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
    });
    const fullRangeVisualBins = buildPoolLiquiditySegments(ticks, {
      currentTick,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[0],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });

    const rawTokenAAmount = sumRawAmounts(rawSegments, "tokenAAmount");
    const rawTokenBAmount = sumRawAmounts(rawSegments, "tokenBAmount");
    const maxSplitFloorDeficit = BigInt(LIQUIDITY_GRAPH_BIN_COUNT * 2 + ticks.length);

    expect(rawTokenAAmount).toBe("12267944499");
    expect(rawTokenBAmount).toBe("9579684752094");

    for (const visibleTickRange of LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES) {
      const { minTick, maxTick } = getVisibleTickWindow(currentTick, visibleTickRange);
      const visualBins = buildPoolLiquiditySegments(ticks, {
        currentTick,
        tokenA,
        tokenB,
        includeTokenAmounts: true,
        visibleTickRange,
        binCount: LIQUIDITY_GRAPH_BIN_COUNT,
      });
      const expectedTokenAAmount = sumClippedRawAmounts(rawSegments, "tokenAAmount", {
        currentTick,
        tokenA,
        tokenB,
        minTick,
        maxTick,
      });
      const expectedTokenBAmount = sumClippedRawAmounts(rawSegments, "tokenBAmount", {
        currentTick,
        tokenA,
        tokenB,
        minTick,
        maxTick,
      });

      expectRawAmountFloorDeficitWithin(
        sumRawAmounts(visualBins, "tokenAAmount"),
        expectedTokenAAmount,
        maxSplitFloorDeficit,
      );
      expectRawAmountFloorDeficitWithin(
        sumRawAmounts(visualBins, "tokenBAmount"),
        expectedTokenBAmount,
        maxSplitFloorDeficit,
      );
    }

    const maxLiquidityRawSegment = findSegmentContainingTick(rawSegments, currentTick);
    const visualBinContainingCurrentTick = findSegmentContainingTick(fullRangeVisualBins, currentTick);

    expect(visualBinContainingCurrentTick.minTick).toBeLessThan(59_520);
    expect(visualBinContainingCurrentTick.maxTick).toBeGreaterThan(73_440);
    expect(
      getRawAmount(visualBinContainingCurrentTick, "tokenAAmount") >
        getRawAmount(maxLiquidityRawSegment, "tokenAAmount"),
    ).toBe(true);
    expect(
      getRawAmount(visualBinContainingCurrentTick, "tokenBAmount") >
        getRawAmount(maxLiquidityRawSegment, "tokenBAmount"),
    ).toBe(true);
  });

  it("keeps the #38 edge bins positive but lower than the fully covered interior", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("GNOT", 6, "gnot");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -6_960, liquidityNet: "418944535899414" },
      { tick: 6_960, liquidityNet: "-418944535899414" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 0,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[3],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });
    const lowerEdge = findSegmentContainingTick(segments, -6_960);
    const upperEdge = findSegmentContainingTick(segments, 6_960);
    const interior = findSegmentContainingTick(segments, 0);

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(lowerEdge.liquidity).toBe("418944535899414");
    expect(upperEdge.liquidity).toBe("418944535899414");
    expect(graphHeightRatio(lowerEdge)).toBeGreaterThan(0);
    expect(graphHeightRatio(upperEdge)).toBeGreaterThan(0);
    expect(graphHeightRatio(lowerEdge)).toBeLessThan(graphHeightRatio(interior));
    expect(graphHeightRatio(upperEdge)).toBeLessThan(graphHeightRatio(interior));
  });

  it("keeps the ETH/USDC default zoom internal boundary bins from collapsing to tiny bars", () => {
    const eth = makeToken("ETH", 6, "test_eth");
    const usdc = makeToken("USDC", 6, "test_usdc");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: -887_220, liquidityNet: "89453877208904" },
      { tick: 69_060, liquidityNet: "153139526890" },
      { tick: 82_920, liquidityNet: "-153139526890" },
      { tick: 887_220, liquidityNet: "-89453877208904" },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 76_013,
      tokenA: eth,
      tokenB: usdc,
      includeTokenAmounts: true,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[3],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    });
    const lowerBoundary = findSegmentContainingTick(segments, 69_060);
    const upperBoundary = findSegmentContainingTick(segments, 82_920);
    const interior = findSegmentContainingTick(segments, 76_013);

    expect(segments.length).toBe(LIQUIDITY_GRAPH_BIN_COUNT);
    expect(lowerBoundary.amountMinTick).toBe(69_060);
    expect(upperBoundary.amountMaxTick).toBe(82_920);
    expect(graphHeightRatio(lowerBoundary)).toBeGreaterThan(0.5);
    expect(graphHeightRatio(upperBoundary)).toBeGreaterThan(0.5);
    expect(graphHeightRatio(interior)).toBeGreaterThan(0.5);
  });

  it("keeps the dev API ETH/USDC page fixture from collapsing one side", () => {
    const eth = makeToken("ETH", 6, "test_eth");
    const usdc = makeToken("USDC", 6, "test_usdc");
    const ticks: PoolLiquidityTickModel[] = [
      { liquidityNet: "89453877208904", tick: -887220 },
      { liquidityNet: "153139526890", tick: 69060 },
      { liquidityNet: "-153139526890", tick: 82920 },
      { liquidityNet: "-89453877208904", tick: 887220 },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 76_013,
      includeTokenAmounts: true,
      tokenA: eth,
      tokenB: usdc,
    });

    expect(segments).toMatchObject([
      segment(-887220, 69060, "89453877208904", {
        currentTickRelation: "outside-below",
        graphHeightRatio: "0.997702757702025718",
        tokenAAmount: { rawAmount: "0", displayAmount: "0" },
        tokenBAmount: { rawAmount: "2825810529452684", displayAmount: "2825810529.452684" },
      }),
      segment(69060, 82920, "89607016735794", {
        currentTickRelation: "inside",
        graphHeightRatio: "0.828633015419145549",
        tokenAAmount: { rawAmount: "585098199928", displayAmount: "585098.199928" },
        tokenBAmount: { rawAmount: "1176734536686910", displayAmount: "1176734536.68691" },
      }),
      segment(82920, 887220, "89453877208904", {
        currentTickRelation: "outside-above",
        graphHeightRatio: "1",
        tokenAAmount: { rawAmount: "1416133740307", displayAmount: "1416133.740307" },
        tokenBAmount: { rawAmount: "0", displayAmount: "0" },
      }),
    ]);
    expect(Number(segments[1].graphHeightRatio) > 0.8).toBe(true);
  });

  it("handles the dev API WUGNOT/GNS ticks fixture without BigInt-to-Number exponent conversion", () => {
    const wugnot = makeToken("WUGNOT", 6, "wugnot");
    const gns = makeToken("GNS", 6, "gns");
    const ticks: PoolLiquidityTickModel[] = [
      { liquidityNet: "447209583690", tick: -887220 },
      { liquidityNet: "3050595494044", tick: 23040 },
      { liquidityNet: "54007015251", tick: 28920 },
      { liquidityNet: "-54007015251", tick: 30900 },
      { liquidityNet: "-3050595494044", tick: 36900 },
      { liquidityNet: "-447209583690", tick: 887220 },
    ];

    const segments = buildPoolLiquiditySegments(ticks, {
      currentTick: 30_000,
      includeTokenAmounts: true,
      tokenA: wugnot,
      tokenB: gns,
    });

    expect(segments).toMatchObject([
      segment(-887220, 23040, "447209583690", {
        currentTickRelation: "outside-below",
        graphHeightRatio: "0.364372004282489012",
        tokenAAmount: { rawAmount: "0", displayAmount: "0" },
        tokenBAmount: { rawAmount: "1415120203422", displayAmount: "1415120.203422" },
      }),
      segment(23040, 28920, "3497805077734", {
        currentTickRelation: "outside-below",
        graphHeightRatio: "0.973993474895518184",
        tokenAAmount: { rawAmount: "0", displayAmount: "0" },
        tokenBAmount: { rawAmount: "3782721581588", displayAmount: "3782721.581588" },
      }),
      segment(28920, 30900, "3551812092985", {
        currentTickRelation: "inside",
        graphHeightRatio: "0.395761652531197769",
        tokenAAmount: { rawAmount: "34873628001", displayAmount: "34873.628001" },
        tokenBAmount: { rawAmount: "836678436122", displayAmount: "836678.436122" },
      }),
      segment(30900, 36900, "3497805077734", {
        currentTickRelation: "outside-above",
        graphHeightRatio: "1",
        tokenAAmount: { rawAmount: "193388223517", displayAmount: "193388.223517" },
        tokenBAmount: { rawAmount: "0", displayAmount: "0" },
      }),
      segment(36900, 887220, "447209583690", {
        currentTickRelation: "outside-above",
        graphHeightRatio: "0.365466706791414659",
        tokenAAmount: { rawAmount: "70676957181", displayAmount: "70676.957181" },
        tokenBAmount: { rawAmount: "0", displayAmount: "0" },
      }),
    ]);
  });
});

describe("createPoolLiquiditySegmentMemo", () => {
  it("retries a failed input without discarding the last successful result", () => {
    const ticks = [
      { tick: 0, liquidityNet: "100" },
      { tick: 100, liquidityNet: "-100" },
    ];
    const initialOptions = { currentTick: 50 };
    const nextOptions = { currentTick: 0 };
    const transform = jest
      .fn(buildPoolLiquiditySegments)
      .mockImplementationOnce(buildPoolLiquiditySegments)
      .mockImplementationOnce(() => {
        throw new Error("Liquidity transform failed");
      });
    const memo = createPoolLiquiditySegmentMemo(transform);

    const initial = memo(ticks, initialOptions);
    expect(() => memo(ticks, nextOptions)).toThrow("Liquidity transform failed");
    expect(memo(ticks, initialOptions)).toBe(initial);
    expect(memo(ticks, nextOptions)).toEqual([
      segment(0, 100, "100", { currentTickRelation: "at-lower-boundary" }),
    ]);
  });

  it("runs the expensive transform once per tick/options input change, not per hover or render", () => {
    const ticks: PoolLiquidityTickModel[] = Array.from({ length: 1_000 }, (_, index) => ({
      tick: index,
      liquidityNet: index === 0 ? "100" : index === 999 ? "-100" : "0",
    }));
    const firstSegments = [segment(0, 999, "100", { currentTickRelation: "inside" })];
    const secondSegments = [segment(0, 1_000, "100", { currentTickRelation: "inside" })];
    let transformCalls = 0;
    const transform = (
      inputTicks: PoolLiquidityTickModel[],
      inputOptions?: PoolLiquiditySegmentBuildOptions,
    ): PoolLiquiditySegmentModel[] => {
      void inputTicks;
      void inputOptions;
      transformCalls += 1;
      return transformCalls === 1 ? firstSegments : secondSegments;
    };
    const memoizedTransform = createPoolLiquiditySegmentMemo(transform);
    const options = { currentTick: 500, visibleTickRange: 200, binCount: LIQUIDITY_GRAPH_BIN_COUNT };

    expect(memoizedTransform(ticks, options)).toBe(firstSegments);
    expect(memoizedTransform(ticks, options)).toBe(firstSegments);
    expect(memoizedTransform(ticks, options)).toBe(firstSegments);
    expect(transformCalls).toBe(1);

    const changedTicks = [...ticks, { tick: 1_000, liquidityNet: "0" }];
    expect(memoizedTransform(changedTicks, options)).toBe(secondSegments);
    expect(transformCalls).toBe(2);
  });

  it("recomputes when the exact current sqrt price or current price changes", () => {
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "100" },
      { tick: 100, liquidityNet: "-100" },
    ];
    const firstSegments = [segment(0, 100, "100", { graphHeightRatio: "0.1" })];
    const secondSegments = [segment(0, 100, "100", { graphHeightRatio: "0.2" })];
    const thirdSegments = [segment(0, 100, "100", { graphHeightRatio: "0.3" })];
    let transformCalls = 0;
    const transform = (
      inputTicks: PoolLiquidityTickModel[],
      inputOptions?: PoolLiquiditySegmentBuildOptions,
    ): PoolLiquiditySegmentModel[] => {
      void inputTicks;
      void inputOptions;
      transformCalls += 1;
      return [firstSegments, secondSegments, thirdSegments][transformCalls - 1] ?? thirdSegments;
    };
    const memoizedTransform = createPoolLiquiditySegmentMemo(transform);
    const options = { currentTick: 76, currentSqrtPriceX96: tickToSqrtPriceX96(76), currentPrice: 1.0076 };

    expect(memoizedTransform(ticks, options)).toBe(firstSegments);
    expect(memoizedTransform(ticks, options)).toBe(firstSegments);
    expect(transformCalls).toBe(1);

    expect(memoizedTransform(ticks, { ...options, currentSqrtPriceX96: tickToSqrtPriceX96(77) })).toBe(secondSegments);
    expect(transformCalls).toBe(2);

    expect(
      memoizedTransform(ticks, { ...options, currentSqrtPriceX96: tickToSqrtPriceX96(77), currentPrice: 1.0077 }),
    ).toBe(thirdSegments);
    expect(transformCalls).toBe(3);
  });
});

describe("derivePoolLiquidityTokenAmounts", () => {
  it("derives tooltip token amounts with concentrated-liquidity math instead of linear tick-width splits", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("GNOT", 18, "gnot");
    const liquidity = "1000000000000000000";
    const minTick = 0;
    const maxTick = 100;
    const currentTick = 50;
    const belowAmounts = getAmountsForLiquidity(
      tickToSqrtPriceX96(-1),
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );
    const insideAmounts = getAmountsForLiquidity(
      tickToSqrtPriceX96(currentTick),
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );
    const aboveAmounts = getAmountsForLiquidity(
      tickToSqrtPriceX96(101),
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );

    expect(
      derivePoolLiquidityTokenAmounts({
        liquidity,
        minTick,
        maxTick,
        currentTick: -1,
        tokenA,
        tokenB,
      }),
    ).toEqual({
      tokenAAmount: { rawAmount: belowAmounts.amount0.toString(), displayAmount: "4987272070.749096" },
      tokenBAmount: { rawAmount: "0", displayAmount: "0" },
    });

    expect(
      derivePoolLiquidityTokenAmounts({
        liquidity,
        minTick,
        maxTick,
        currentTick,
        tokenA,
        tokenB,
      }),
    ).toEqual({
      tokenAAmount: { rawAmount: insideAmounts.amount0.toString(), displayAmount: "2490519147.795409" },
      tokenBAmount: { rawAmount: insideAmounts.amount1.toString(), displayAmount: "0.002503002301265531" },
    });

    expect(
      derivePoolLiquidityTokenAmounts({
        liquidity,
        minTick,
        maxTick,
        currentTick: 101,
        tokenA,
        tokenB,
      }),
    ).toEqual({
      tokenAAmount: { rawAmount: "0", displayAmount: "0" },
      tokenBAmount: {
        rawAmount: aboveAmounts.amount1.toString(),
        displayAmount: "0.005012269623051203",
      },
    });
  });

  it("uses exact currentSqrtPriceX96 before the currentTick boundary", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("USDT", 6, "usdt");
    const liquidity = "1000000000000000000";
    const minTick = 0;
    const maxTick = 100;
    const exactCurrentSqrtPriceX96 = tickToSqrtPriceX96(50);
    const exactAmounts = getAmountsForLiquidity(
      exactCurrentSqrtPriceX96,
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );
    const boundaryAmounts = getAmountsForLiquidity(
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );

    const amounts = derivePoolLiquidityTokenAmounts({
      liquidity,
      minTick,
      maxTick,
      currentTick: minTick,
      currentSqrtPriceX96: exactCurrentSqrtPriceX96,
      tokenA,
      tokenB,
    });

    expect(amounts).toEqual({
      tokenAAmount: { rawAmount: exactAmounts.amount0.toString(), displayAmount: "2490519147.795409" },
      tokenBAmount: { rawAmount: exactAmounts.amount1.toString(), displayAmount: "2503002301.265531" },
    });
    expect(BigInt(amounts.tokenAAmount.rawAmount) < boundaryAmounts.amount0).toBe(true);
    expect(BigInt(amounts.tokenBAmount.rawAmount) > 0n).toBe(true);
  });

  it("uses exact currentPrice for the USDC/USDT fee-100 current tick mismatch", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("USDT", 6, "usdt");
    const ticks: PoolLiquidityTickModel[] = [
      { tick: 0, liquidityNet: "2005104374357378" },
      { tick: 100, liquidityNet: "-2005104374357378" },
    ];
    const currentTick = 76;
    const currentPrice = 1.0076938991871397;
    const priceSegments = buildPoolLiquiditySegments(ticks, {
      currentTick,
      currentPrice,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
    });
    const tickBoundarySegments = buildPoolLiquiditySegments(ticks, {
      currentTick,
      tokenA,
      tokenB,
      includeTokenAmounts: true,
    });
    const priceRawTokenA = BigInt(sumRawAmounts(priceSegments, "tokenAAmount"));
    const tickBoundaryRawTokenA = BigInt(sumRawAmounts(tickBoundarySegments, "tokenAAmount"));
    const expectedPriceRawTokenA = 2_330_692_486_402n;
    const expectedTickBoundaryRawTokenA = 2_395_442_455_598n;

    expect(priceRawTokenA < 2_350_000_000_000n).toBe(true);
    expect(priceRawTokenA > 2_320_000_000_000n).toBe(true);
    expect(absBigInt(priceRawTokenA - expectedPriceRawTokenA) <= 10_000n).toBe(true);
    expect(absBigInt(tickBoundaryRawTokenA - expectedTickBoundaryRawTokenA) <= 1_000_000n).toBe(true);
    expect(tickBoundaryRawTokenA - priceRawTokenA > 60_000_000_000n).toBe(true);
  });

  it("uses currentSqrtPriceX96 before currentPrice", () => {
    const tokenA = makeToken("USDC", 6, "usdc");
    const tokenB = makeToken("USDT", 6, "usdt");
    const liquidity = "1000000000000000000";
    const minTick = 0;
    const maxTick = 100;
    const exactCurrentSqrtPriceX96 = tickToSqrtPriceX96(25);
    const exactAmounts = getAmountsForLiquidity(
      exactCurrentSqrtPriceX96,
      tickToSqrtPriceX96(minTick),
      tickToSqrtPriceX96(maxTick),
      BigInt(liquidity),
    );

    expect(
      derivePoolLiquidityTokenAmounts({
        liquidity,
        minTick,
        maxTick,
        currentTick: 0,
        currentSqrtPriceX96: exactCurrentSqrtPriceX96,
        currentPrice: 1.009,
        tokenA,
        tokenB,
      }),
    ).toEqual({
      tokenAAmount: { rawAmount: exactAmounts.amount0.toString(), displayAmount: "3738115413.094571" },
      tokenBAmount: { rawAmount: exactAmounts.amount1.toString(), displayAmount: "1250719001.622256" },
    });
  });
});
