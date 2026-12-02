import BigNumber from "bignumber.js";

import type { TokenModel } from "@models/token/token-model";
import { checkGnotPath } from "@utils/common";
import { sortTokenPaths } from "@utils/sort-utils";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { priceToNearTick, priceX96ToNearTick } from "@utils/swap-utils";

export const snapPoolAddStartingTick = (tick: number, tickSpacing: number): number => {
  return priceX96ToNearTick(tickToSqrtPriceX96(tick), tickSpacing);
};

const getPoolOrderPath = (token: TokenModel): string => {
  return token.wrappedPath || checkGnotPath(token.path) || token.path;
};


export const resolvePoolAddStartingTick = (
  displayPrice: string,
  tokenA: TokenModel,
  tokenB: TokenModel,
  tickSpacing: number,
): number | null => {
  const price = BigNumber(displayPrice);
  if (!price.isFinite() || !price.isGreaterThan(0)) {
    return null;
  }

  const rawPrice = price.shiftedBy(tokenB.decimals - tokenA.decimals).toFixed();
  const [firstPath] = [getPoolOrderPath(tokenA), getPoolOrderPath(tokenB)].sort(sortTokenPaths);
  const tick = priceToNearTick(rawPrice, tickSpacing);
  if (!Number.isFinite(tick)) return null;
  return firstPath === getPoolOrderPath(tokenA) ? tick : -tick;
};
