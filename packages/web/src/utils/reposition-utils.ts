import { SwapRouteRequest } from "@repositories/swap-router/request/swap-route-request";
import { TokenModel } from "@models/token/token-model";
import BigNumber from "bignumber.js";

import { getAmountsForLiquidity } from "./liquidity-utils";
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
 * Builds the route lookup request for the remainder that must be swapped to reach the
 * new position ratio. Amounts are decimal strings; a zero or invalid remainder is `null`.
 */
export function makeRepositionSwapEstimateRequest(
  tokenA: TokenModel,
  tokenB: TokenModel,
  currentAmounts: RepositionAmounts,
  initialEstimatedRepositionAmounts: RepositionAmounts,
): RepositionSwapEstimateRequest {
  const { amountA, amountB } = currentAmounts;
  const { amountA: repositionAmountA, amountB: repositionAmountB } = initialEstimatedRepositionAmounts;

  const isSwapAtoB = BigNumber(amountA).isGreaterThan(repositionAmountA);
  const amount = isSwapAtoB
    ? BigNumber(amountA).minus(repositionAmountA)
    : BigNumber(amountB).minus(repositionAmountB);
  return {
    inputToken: isSwapAtoB ? tokenA : tokenB,
    outputToken: isSwapAtoB ? tokenB : tokenA,
    tokenAmount: amount.isFinite() && amount.isGreaterThan(0) ? amount.toFixed() : null,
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
