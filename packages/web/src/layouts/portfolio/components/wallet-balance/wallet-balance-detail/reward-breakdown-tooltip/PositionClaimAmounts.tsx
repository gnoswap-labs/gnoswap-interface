import React from "react";
import BigNumber from "bignumber.js";

import { useGetPositionRewardsById } from "@query/positions/use-get-position-rewards-by-id";
import { formatPoolPairAmount } from "@utils/new-number-utils";

export interface PositionClaimToken {
  path: string;
  label: string;
  decimals: number;
}

export function PositionClaimAmounts({ address, positionId, swapFees, tokens }: {
  address: string;
  positionId: string;
  swapFees: boolean;
  tokens: PositionClaimToken[];
}) {
  const { data, isSuccess } = useGetPositionRewardsById({ address, positionId });
  const amounts = new Map<string, BigNumber>();
  if (isSuccess && data) {
    const { swapFee, internalReward, externalReward } = data.claimable;
    for (const rows of swapFees ? [swapFee] : [internalReward, externalReward]) {
      for (const { tokenPath, amount } of rows) {
        const previous = amounts.get(tokenPath);
        amounts.set(tokenPath, previous ? previous.plus(amount) : BigNumber(amount));
      }
    }
  }
  return <>{tokens.map(({ path, decimals, label }) => {
    const amount = amounts.get(path);
    if (!amount?.isFinite()) return label;
    return `${formatPoolPairAmount(amount.shiftedBy(-decimals), { decimals, isKMB: false })} ${label}`;
  }).join(" · ")}</>;
}
