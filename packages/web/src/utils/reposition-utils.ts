import { SwapRouteRequest } from "@repositories/swap-router/request/swap-route-request";
import { TokenModel } from "@models/token/token-model";
import BigNumber from "bignumber.js";

import { getAmountsForLiquidity, getLiquidityForAmount0, getLiquidityForAmount1 } from "./liquidity-utils";
import { Q96, tickToSqrtPriceX96 } from "./math.utils";
import { toShiftBitInt } from "./number-utils";
import { calculateSlippageLimitAmount, getDepositAmountsByAmountA, getDepositAmountsByAmountB, priceToTick } from "./swap-utils";
import { makeDisplayTokenAmountString, makeRawTokenAmount } from "./token-utils";


/** Decimal-string pair of token amounts. Amounts stay strings so values above 2^53 raw units are exact. */
export interface RepositionAmounts {
  amountA: string;
  amountB: string;
}

/** Converts a raw (integer) amount to its display amount as a decimal string. */
function rawToDisplayString(amount: bigint | number | string, decimals: number): string {
  return BigNumber(amount.toString()).shiftedBy(-decimals).toFixed();
}

export function getRepositionAmountsByPriceRange(
  _currentPrice: number,
  sqrtPriceX96: bigint,
  repositionMinPrice: number,
  repositionMaxPrice: number,
  originMinPrice: number,
  originMaxPrice: number,
  originToken0Balance: string,
  originToken1Balance: string,
  tokenA: TokenModel,
  tokenB: TokenModel,
): RepositionAmounts {
  const lowerTick = priceToTick(repositionMinPrice);
  const upperTick = priceToTick(repositionMaxPrice);
  if (lowerTick === priceToTick(originMinPrice) && upperTick === priceToTick(originMaxPrice)) {
    return { amountA: originToken0Balance, amountB: originToken1Balance };
  }

  const amount0 = BigInt(makeRawTokenAmount(tokenA, originToken0Balance) ?? "0");
  const amount1 = BigInt(makeRawTokenAmount(tokenB, originToken1Balance) ?? "0");
  const { amount0: sample0, amount1: sample1 } = getAmountsForLiquidity(
    sqrtPriceX96,
    tickToSqrtPriceX96(lowerTick),
    tickToSqrtPriceX96(upperTick),
    1n << 128n,
  );
  const priceNumerator = sqrtPriceX96 * sqrtPriceX96;
  const priceDenominator = Q96 * Q96;
  const totalValue = amount0 * priceNumerator + amount1 * priceDenominator;
  const sampleValue = sample0 * priceNumerator + sample1 * priceDenominator;
  if (sampleValue === 0n) return { amountA: "0", amountB: "0" };

  return {
    amountA: makeDisplayTokenAmountString(tokenA, (totalValue * sample0) / sampleValue) ?? "0",
    amountB: makeDisplayTokenAmountString(tokenB, (totalValue * sample1) / sampleValue) ?? "0",
  };
}

/** Returns the no-swap mint amounts, or null when the submitted caps cannot reproduce the planned liquidity. */
export function getNoSwapRepositionAmounts(
  sqrtPriceX96: bigint,
  minTick: number,
  maxTick: number,
  tokenA: TokenModel,
  tokenB: TokenModel,
  available: RepositionAmounts,
): RepositionAmounts | null {
  const rawA = makeRawTokenAmount(tokenA, available.amountA);
  const rawB = makeRawTokenAmount(tokenB, available.amountB);
  if (rawA === null || rawB === null) return null;
  const [balanceA, balanceB] = [BigInt(rawA), BigInt(rawB)];
  if (balanceA < 0n || balanceB < 0n) return null;

  const lower = tickToSqrtPriceX96(minTick);
  const upper = tickToSqrtPriceX96(maxTick);
  const startA = sqrtPriceX96 > lower ? sqrtPriceX96 : lower;
  const endB = sqrtPriceX96 < upper ? sqrtPriceX96 : upper;
  const usesA = startA < upper;
  const usesB = lower < endB;
  const liquidityA = usesA ? getLiquidityForAmount0(startA, upper, balanceA) : null;
  const liquidityB = usesB ? getLiquidityForAmount1(lower, endB, balanceB) : null;
  const liquidity =
    liquidityA === null ? liquidityB : liquidityB === null || liquidityA < liquidityB ? liquidityA : liquidityB;
  if (!liquidity) return null;

  // A positive liquidity delta rounds the required token amounts up, unlike a withdrawal.
  const divideUp = (numerator: bigint, denominator: bigint) => (numerator + denominator - 1n) / denominator;
  const amountA = usesA ? divideUp((liquidity << 96n) * (upper - startA), upper * startA) : 0n;
  // The contract floors startA * upper / Q96 before deriving liquidity from the cap.
  // A rounded-up token debit can still be too small to reproduce the planned liquidity.
  if (usesA && getLiquidityForAmount0(startA, upper, amountA) < liquidity) return null;
  const amountB = usesB ? divideUp(liquidity * (endB - lower), Q96) : 0n;
  return {
    amountA: rawToDisplayString(amountA, tokenA.decimals),
    amountB: rawToDisplayString(amountB, tokenB.decimals),
  };
}

export function getRepositionAmountsWithSwapSimulation(
  currentPrice: number,
  sqrtPriceX96: bigint,
  repositionMinPrice: number,
  repositionMaxPrice: number,
  tokenA: TokenModel,
  tokenB: TokenModel,
  currentAmounts: RepositionAmounts,
  initialEstimatedRepositionAmounts: RepositionAmounts,
  swapInputToken: TokenModel,
  swapOutputAmount: string,
): RepositionAmounts {
  const { amountA, amountB } = currentAmounts;
  const { amountA: repositionAmountA, amountB: repositionAmountB } = initialEstimatedRepositionAmounts;

  const isSwapAtoB = swapInputToken === tokenA;

  if (isSwapAtoB) {
    const estimatedAmountA = BigNumber(repositionAmountA);
    const estimatedAmountB = BigNumber(makeDisplayTokenAmountString(tokenB, swapOutputAmount) ?? "0").plus(amountB);

    if (estimatedAmountA.isZero()) {
      return {
        amountA: estimatedAmountA.toFixed(),
        amountB: estimatedAmountB.toFixed(),
      };
    }

    const isInsufficientQuantity = BigNumber(repositionAmountB).isGreaterThan(estimatedAmountB);

    if (isInsufficientQuantity) {
      const depositAmounts = getDepositAmountsByAmountB(
        currentPrice,
        sqrtPriceX96,
        repositionMinPrice || 1,
        repositionMaxPrice || 1,
        toShiftBitInt(estimatedAmountB.toFixed(), tokenB.decimals),
      );
      return {
        amountA: rawToDisplayString(depositAmounts.amountA, tokenA.decimals),
        amountB: rawToDisplayString(depositAmounts.amountB, tokenB.decimals),
      };
    }

    const depositAmounts = getDepositAmountsByAmountA(
      currentPrice,
      sqrtPriceX96,
      repositionMinPrice || 1,
      repositionMaxPrice || 1,
      toShiftBitInt(estimatedAmountA.toFixed(), tokenA.decimals),
    );
    return {
      amountA: rawToDisplayString(depositAmounts.amountA, tokenA.decimals),
      amountB: rawToDisplayString(depositAmounts.amountB, tokenB.decimals),
    };
  }

  const estimatedAmountA = BigNumber(makeDisplayTokenAmountString(tokenA, swapOutputAmount) ?? "0").plus(amountA);
  const estimatedAmountB = BigNumber(repositionAmountB);

  if (estimatedAmountB.isZero()) {
    return {
      amountA: estimatedAmountA.toFixed(),
      amountB: estimatedAmountB.toFixed(),
    };
  }

  const isInsufficientQuantity = BigNumber(repositionAmountA).isGreaterThan(estimatedAmountA);

  if (isInsufficientQuantity) {
    const depositAmounts = getDepositAmountsByAmountA(
      currentPrice,
      sqrtPriceX96,
      repositionMinPrice || 1,
      repositionMaxPrice || 1,
      toShiftBitInt(estimatedAmountA.toFixed(), tokenA.decimals),
    );
    return {
      amountA: rawToDisplayString(depositAmounts.amountA, tokenA.decimals),
      amountB: rawToDisplayString(depositAmounts.amountB, tokenB.decimals),
    };
  }

  const depositAmounts = getDepositAmountsByAmountB(
    currentPrice,
    sqrtPriceX96,
    repositionMinPrice || 1,
    repositionMaxPrice || 1,
    toShiftBitInt(estimatedAmountB.toFixed(), tokenB.decimals),
  );

  return {
    amountA: rawToDisplayString(depositAmounts.amountA, tokenA.decimals),
    amountB: rawToDisplayString(depositAmounts.amountB, tokenB.decimals),
  };
}

export interface RepositionSwapEstimateRequest {
  inputToken: TokenModel;
  outputToken: TokenModel;
  /** Decimal string; null when there is nothing to swap. */
  tokenAmount: string | null;
  exactType: "EXACT_IN";
}

/**
 * Builds a route lookup only when one token has a surplus and the other has a shortfall.
 * Rounding leftovers alone do not require a swap.
 */
export function makeRepositionSwapEstimateRequest(
  tokenA: TokenModel,
  tokenB: TokenModel,
  currentAmounts: RepositionAmounts,
  initialEstimatedRepositionAmounts: RepositionAmounts,
): RepositionSwapEstimateRequest {
  const { amountA, amountB } = currentAmounts;
  const { amountA: repositionAmountA, amountB: repositionAmountB } = initialEstimatedRepositionAmounts;

  const deltaA = BigNumber(amountA).minus(repositionAmountA);
  const deltaB = BigNumber(amountB).minus(repositionAmountB);
  const isSwapAtoB = deltaA.gt(0) && deltaB.lt(0);
  const isSwapBtoA = deltaB.gt(0) && deltaA.lt(0);
  const amount = isSwapAtoB ? deltaA : isSwapBtoA ? deltaB : null;
  return {
    inputToken: isSwapAtoB ? tokenA : tokenB,
    outputToken: isSwapAtoB ? tokenB : tokenA,
    tokenAmount: amount && deltaA.isFinite() && deltaB.isFinite() ? amount.toFixed() : null,
    exactType: "EXACT_IN",
  };
}

/**
 * Computes the swap amount and slippage limit for the reposition swap as decimal strings.
 * EXACT_IN: input = current - target, limit = minimum output (rounded down).
 * EXACT_OUT: output = target - current, limit = maximum input (rounded up).
 */
export function makeRepositionSwapAmounts(
  estimateRequest: Pick<RepositionSwapEstimateRequest, "inputToken" | "outputToken"> & {
    exactType: "EXACT_IN" | "EXACT_OUT";
  },
  isSwapAtoB: boolean,
  currentAmounts: RepositionAmounts,
  estimatedRepositionAmounts: RepositionAmounts,
  slippage: number,
): Pick<SwapRouteRequest, "tokenAmount" | "tokenAmountLimit"> {
  const isExactIn = estimateRequest.exactType === "EXACT_IN";

  const inputAmount = isSwapAtoB
    ? BigNumber(currentAmounts.amountA).minus(estimatedRepositionAmounts.amountA)
    : BigNumber(currentAmounts.amountB).minus(estimatedRepositionAmounts.amountB);

  const outputAmount = isSwapAtoB
    ? BigNumber(estimatedRepositionAmounts.amountB).minus(currentAmounts.amountB)
    : BigNumber(estimatedRepositionAmounts.amountA).minus(currentAmounts.amountA);

  return {
    tokenAmount: isExactIn ? inputAmount.toFixed() : outputAmount.toFixed(),
    tokenAmountLimit: isExactIn
      ? calculateSlippageLimitAmount(outputAmount.toFixed(), slippage, "EXACT_IN", estimateRequest.outputToken.decimals)
      : calculateSlippageLimitAmount(inputAmount.toFixed(), slippage, "EXACT_OUT", estimateRequest.inputToken.decimals),
  };
}
