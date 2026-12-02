import BigNumber from "bignumber.js";
import { SwapFeeTierInfoMap, SwapFeeTierMaxPriceRangeMap, SwapFeeTierType } from "@constants/option.constant";
import { MAX_TICK, MIN_TICK, Q96 } from "@constants/swap.constant";
import { SwapSummaryInfo } from "@models/swap/swap-summary-info";
import {
  getAmount0ForLiquidity,
  getAmount1ForLiquidity,
  getLiquidityForAmount0,
  getLiquidityForAmount1,
} from "./liquidity-utils";
import { tickToSqrtPriceX96 } from "./math.utils";
import { toNumberFormat } from "./number-utils";
import { convertToKMB } from "./stake-position-utils";

const Q192 = Q96 * Q96;
const Q192_DECIMAL_INVERSE = BigNumber(5).pow(192).shiftedBy(-192);

function decimalPriceFraction(price: string | number | bigint): [bigint, bigint] | null {
  const value = BigNumber(price.toString());
  if (!value.isFinite() || !value.isGreaterThan(0)) {
    return null;
  }
  const [whole, fraction = ""] = value.toFixed().split(".");
  return [BigInt(`${whole}${fraction}`), 10n ** BigInt(fraction.length)];
}

function integerSqrt(value: bigint): bigint {
  if (value < 2n) return value;
  let result = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  let next = (result + value / result) >> 1n;
  while (next < result) {
    result = next;
    next = (result + value / result) >> 1n;
  }
  return result;
}

function nearestTickForFraction(numerator: bigint, denominator: bigint, tickSpacing: number): number {
  if (!Number.isInteger(tickSpacing) || tickSpacing <= 0) return NaN;
  const scaledPrice = numerator * Q192;
  const maxTick = MAX_TICK - (MAX_TICK % tickSpacing);
  let low = -maxTick / tickSpacing;
  let high = maxTick / tickSpacing;
  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2);
    const sqrt = tickToSqrtPriceX96(middle * tickSpacing);
    if (sqrt * sqrt * denominator <= scaledPrice) low = middle;
    else high = middle - 1;
  }
  if (low === maxTick / tickSpacing) return low * tickSpacing;

  const lowerSqrt = tickToSqrtPriceX96(low * tickSpacing);
  const upperSqrt = tickToSqrtPriceX96((low + 1) * tickSpacing);
  return (scaledPrice >= lowerSqrt * upperSqrt * denominator ? low + 1 : low) * tickSpacing;
}

function nearestTickForPrice(price: string | number | bigint, tickSpacing: number): number {
  const fraction = decimalPriceFraction(price);
  return fraction ? nearestTickForFraction(fraction[0], fraction[1], tickSpacing) : NaN;
}

export function makeSwapFeeTier(value: string | number): SwapFeeTierType {
  for (const swapFeeTierInfo of Object.values(SwapFeeTierInfoMap)) {
    if (swapFeeTierInfo.fee === Number(value)) {
      return swapFeeTierInfo.type;
    }
  }
  return "NONE";
}

export function makeSwapFeeTierByTickSpacing(tickSpacing: number): SwapFeeTierType {
  for (const swapFeeTierInfo of Object.values(SwapFeeTierInfoMap)) {
    if (swapFeeTierInfo.tickSpacing == tickSpacing) {
      return swapFeeTierInfo.type;
    }
  }
  return "NONE";
}

export function priceToTick(price: number | bigint | string) {
  return nearestTickForPrice(price, 1);
}

export function priceToBoundedTick(price: number | bigint | string, feeTier: SwapFeeTierType) {
  const { minTick, minPrice, maxTick, maxPrice } = SwapFeeTierMaxPriceRangeMap[feeTier];
  const currentPrice = BigNumber(price.toString());

  if (currentPrice.isLessThanOrEqualTo(minPrice)) return minTick;
  if (currentPrice.isGreaterThanOrEqualTo(maxPrice)) return maxTick;
  return Math.max(minTick, Math.min(maxTick, priceToTick(price)));
}

export function findNearPrice(price: number, tickSpacing: number) {
  const feeTier = makeSwapFeeTierByTickSpacing(tickSpacing);
  const { minPrice, maxPrice } = SwapFeeTierMaxPriceRangeMap[feeTier];
  let currentPrice = price;
  if (currentPrice <= minPrice) {
    currentPrice = minPrice;
  } else if (currentPrice >= maxPrice) {
    currentPrice = maxPrice;
  }

  const tickRaw = priceToTick(currentPrice);
  const tickAbs = Math.abs(tickRaw);
  const mod = tickAbs % tickSpacing;
  const sign = Math.sign(tickRaw);

  const previouTickAbs = tickAbs - mod;
  const nextTickAbs = tickAbs - mod + tickSpacing;
  const previousPrice = tickToPrice(previouTickAbs * sign);
  const nextPrice = tickToPrice(nextTickAbs * sign);

  if (Math.abs(previousPrice - currentPrice) > Math.abs(nextPrice - currentPrice)) {
    return nextPrice;
  }
  return previousPrice;
}

export function priceToNearTick(price: number | bigint | string, tickSpacing: number) {
  return nearestTickForPrice(price, tickSpacing);
}

export function priceToSqrtX96(price: number | bigint | string): bigint {
  const fraction = decimalPriceFraction(price);
  if (!fraction) return 0n;
  return integerSqrt((fraction[0] * Q192) / fraction[1]);
}

export function rawBySqrtX96(value: number | bigint | string) {
  return BigNumber(value.toString()).pow(2).multipliedBy(Q192_DECIMAL_INVERSE).toNumber();
}

export function priceX96ToNearTick(priceX96: bigint | string, tickSpacing: number) {
  const sqrtPrice = BigInt(priceX96);
  return nearestTickForFraction(sqrtPrice * sqrtPrice, Q192, tickSpacing);
}

export function tickToPrice(tick: number) {
  const sqrtPriceX96 = tickToSqrtPriceX96(tick);
  return rawBySqrtX96(sqrtPriceX96);
}

export function tickToPriceStr(
  tick: number,
  options: {
    isEnd?: boolean;
    decimals?: number;
    isFormat?: boolean;
  },
) {
  const isFormat = options?.isFormat === undefined ? true : options?.isFormat;
  if (options?.isEnd) {
    return tick < 0 ? "0" : "∞";
  }

  const decimalsLimit = options?.decimals || 4;
  const result = BigNumber(tickToPrice(tick).toString())
    .toFormat(decimalsLimit)
    .replace(/\.?0+$/, "");
  if (result === "0") {
    return "0";
  }

  if (isFormat) {
    return convertToKMB(result.replace(/,/g, ""), {
      ignoreSmallValueFormat: true,
    });
  }

  return result;
}

export function feeBoostByPrices(minPrice: number | null, maxPrice: number | null) {
  if (minPrice === null || maxPrice === null || minPrice > maxPrice) {
    return null;
  }
  const sqrt4Value = BigNumber(minPrice / maxPrice)
    .squareRoot()
    .squareRoot()
    .abs();
  return BigNumber(1)
    .dividedBy(1 - sqrt4Value.toNumber())
    .toNumber();
}

export function feeBoostRateByPrices(minPrice: number | null, maxPrice: number | null) {
  const feeBoost = feeBoostByPrices(minPrice, maxPrice);
  if (feeBoost === null) {
    return null;
  }

  return BigNumber(feeBoost).toFixed(2);
}

export function sqrtPriceX96ToTick(priceX96: bigint | string) {
  const price = BigInt(priceX96);
  let low: number = MIN_TICK;
  let high: number = MAX_TICK;
  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2);
    if (tickToSqrtPriceX96(middle) <= price) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * This function checks to determine if it is the end tick of the range.
 *
 * @param tick
 * @param fee
 * @returns
 */
export function isEndTickBy(tick: number, fee: string): boolean {
  const feeTier = makeSwapFeeTier(fee);

  const priceRangeMap = SwapFeeTierMaxPriceRangeMap[feeTier];
  if (!priceRangeMap) {
    return tick === MAX_TICK || tick === MIN_TICK;
  }

  const { maxTick, minTick } = priceRangeMap;

  return tick === maxTick || tick === minTick;
}

export function getDepositAmountsByAmountA(
  _currentPrice: number,
  sqrtPriceX96: bigint,
  minPrice: number,
  maxPrice: number,
  amount: bigint,
) {
  const minPriceX96 = tickToSqrtPriceX96(priceToTick(minPrice));
  const maxPriceX96 = tickToSqrtPriceX96(priceToTick(maxPrice));
  if (sqrtPriceX96 >= maxPriceX96) {
    return { amountA: 0n, amountB: 0n };
  }
  if (sqrtPriceX96 <= minPriceX96) {
    return { amountA: amount, amountB: 0n };
  }

  const liquidity = getLiquidityForAmount0(sqrtPriceX96, maxPriceX96, amount);
  const amountB = getAmount1ForLiquidity(sqrtPriceX96, minPriceX96, liquidity);

  return {
    amountA: amount,
    amountB,
  };
}

export function getDepositAmountsByAmountB(
  _currentPrice: number,
  sqrtPriceX96: bigint,
  minPrice: number,
  maxPrice: number,
  amount: bigint,
) {
  const minPriceX96 = tickToSqrtPriceX96(priceToTick(minPrice));
  const maxPriceX96 = tickToSqrtPriceX96(priceToTick(maxPrice));
  if (sqrtPriceX96 >= maxPriceX96) {
    return { amountA: 0n, amountB: amount };
  }
  if (sqrtPriceX96 <= minPriceX96) {
    return { amountA: 0n, amountB: 0n };
  }

  const liquidity = getLiquidityForAmount1(sqrtPriceX96, minPriceX96, amount);
  const amountA = getAmount0ForLiquidity(sqrtPriceX96, maxPriceX96, liquidity);

  return {
    amountA,
    amountB: amount,
  };
}


type RouterFeeSummary = Pick<SwapSummaryInfo, "tokenB" | "routerFeeAmountRaw" | "tokenBPriceUSD">;

/** Below this a USD fee is shown as "<$0.01" instead of an amount that would round to nothing. */
const MIN_DISPLAYED_FEE_USD = 0.01;

/**
 * The router fee as shown to the user, taken from the quote's raw `feeAmount`: units of the OUTPUT token
 * (`tokenB`) for both exact modes. It is the USD value when `tokenB` has a price, otherwise the token amount.
 *
 * The amount is never derived from the fee rate or from the quoted amounts. A quote without a fee amount
 * shows "-"; a fee of exactly zero shows zero.
 */
export function formatRouterFeeStr(swapSummaryInfo: RouterFeeSummary | null): string {
  if (!swapSummaryInfo || swapSummaryInfo.routerFeeAmountRaw === null) return "-";

  const { routerFeeAmountRaw, tokenB, tokenBPriceUSD } = swapSummaryInfo;
  const feeAmount = BigNumber(routerFeeAmountRaw).shiftedBy(-tokenB.decimals);
  if (!feeAmount.isFinite()) return "-";

  if (tokenBPriceUSD === null) {
    return `${toNumberFormat(feeAmount, tokenB.decimals)} ${tokenB.displaySymbol}`;
  }

  const feeUSD = feeAmount.multipliedBy(tokenBPriceUSD);
  if (feeUSD.isZero()) return "$0";

  return feeUSD.isLessThan(MIN_DISPLAYED_FEE_USD) ? "<$0.01" : `$${toNumberFormat(feeUSD, 2)}`;
}

export type BroadcastMessageData = {
  tokenASymbol: string;
  tokenBSymbol: string;
  tokenAAmount: string;
  tokenBAmount: string;
};

export type SwapResponse = string[];

/**
 * Determines the correct token symbols and amounts based on swap direction.
 *
 * @param broadcastMessage - The original broadcast message containing token symbols
 * @param isExactIn - Whether the swap is exact input (true) or exact output (false)
 * @param response - Array containing the swap response amounts [amount0, amount1]
 * @returns Object with swapped token symbols and amounts based on swap direction
 */
export function getSwappedTokenData(
  broadcastMessage: BroadcastMessageData,
  isExactIn: boolean,
  response: SwapResponse,
) {
  const { tokenASymbol: originalTokenASymbol, tokenBSymbol: originalTokenBSymbol } = broadcastMessage;
  const [amount0 = "0", amount1 = "0"] = response || [];

  return {
    token0Symbol: isExactIn ? originalTokenASymbol : originalTokenBSymbol,
    token1Symbol: isExactIn ? originalTokenBSymbol : originalTokenASymbol,
    token0Amount: isExactIn ? amount0 : amount1,
    token1Amount: isExactIn ? amount1 : amount0,
  };
}

/**
 * Applies the slippage tolerance to an estimated amount and returns the limit as a decimal string.
 *
 * - EXACT_IN: minimum output. Rounded down so the limit never exceeds what the quote guarantees.
 * - EXACT_OUT: maximum input. Rounded up so an atomic-unit boundary does not understate the
 *   configured tolerance (e.g. 0.000001 * 1.005 -> 0.000002 for a 6-decimal token).
 *
 * All arithmetic stays in BigNumber; amounts above Number.MAX_SAFE_INTEGER keep every digit.
 */
export function calculateSlippageLimitAmount(
  estimatedAmount: string,
  slippage: number,
  direction: "EXACT_IN" | "EXACT_OUT",
  decimals: number,
): string {
  const estimated = BigNumber(estimatedAmount);
  if (!estimated.isFinite() || Number.isNaN(slippage)) {
    return "0";
  }

  const slippageMultiplier = direction === "EXACT_IN" ? BigNumber(100).minus(slippage) : BigNumber(100).plus(slippage);
  const roundingMode = direction === "EXACT_IN" ? BigNumber.ROUND_DOWN : BigNumber.ROUND_UP;
  const limit = estimated.multipliedBy(slippageMultiplier).shiftedBy(-2).decimalPlaces(decimals, roundingMode);

  if (limit.isLessThanOrEqualTo(0)) {
    return "0";
  }

  return limit.toFixed();
}
