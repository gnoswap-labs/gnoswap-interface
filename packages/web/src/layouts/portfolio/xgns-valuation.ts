import BigNumber from "bignumber.js";

import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import type { TokenPriceModel } from "@models/token/token-price-model";

export function getXgnsValue(
  balances: readonly { path: string; amount: string }[] | undefined,
  prices: Record<string, TokenPriceModel> | undefined,
) {
  if (!balances) return { displayAmount: undefined, usdValue: null };

  const raw = balances.find(balance => balance.path === XGNS_TOKEN.path)?.amount ?? "0";
  const amount = BigNumber(raw).shiftedBy(-XGNS_TOKEN.decimals);
  const displayAmount = amount.toFixed();
  if (amount.isZero()) return { displayAmount, usdValue: amount };

  const quote = prices?.[GNS_TOKEN.path]?.pricesBefore?.latestPrice;
  const price = quote == null ? null : BigNumber(quote);
  const usdValue = price?.isFinite() && price.isGreaterThanOrEqualTo(0) ? amount.multipliedBy(price) : null;
  return { displayAmount, usdValue };
}
