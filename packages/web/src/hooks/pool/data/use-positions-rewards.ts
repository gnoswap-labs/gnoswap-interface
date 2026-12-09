import BigNumber from "bignumber.js";
import { useMemo } from "react";

import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { checkGnotPath } from "@utils/common";
import { formatOtherPrice, formatPoolPairAmount } from "@utils/new-number-utils";
import { TokenModel } from "@models/token/token-model";

type RewardAccum = {
  token: TokenModel;
  type: "SWAP_FEE" | "STAKING_REWARDS";
  amount: string | null;
  amountUSD: string;
  rawAmountUsd: string | null;
};
export interface PositionsRewardsProps {
  positions: PoolPositionModel[];
}

const getValidTokenPrice = (value: string | number | null | undefined): BigNumber | null => {
  if (value == null || value === "") return null;
  const price = BigNumber(value);
  return price.isFinite() && !price.isLessThan(0) ? price : null;
};

export const usePositionsRewards = ({ positions }: PositionsRewardsProps) => {
  const { tokens, tokenPrices } = useTokenData(true);
  const { getGnotPath } = useGnotToGnot();

  const pooledTokenInfos = useMemo(() => {
    if (positions.length === 0) {
      return [];
    }
    const tokenA = positions[0].pool.tokenA;
    const tokenB = positions[0].pool.tokenB;
    const [pooledTokenAAmount, pooledTokenBAmount] = positions.reduce<[BigNumber | null, BigNumber | null]>(
      ([amountA, amountB], position) => [
        position.tokenABalance ? (amountA ?? BigNumber(0)).plus(position.tokenABalance) : amountA,
        position.tokenBBalance ? (amountB ?? BigNumber(0)).plus(position.tokenBBalance) : amountB,
      ],
      [null, null],
    );

    const tokenAPriceId = checkGnotPath(tokenA.priceID);
    const tokenBPriceId = checkGnotPath(tokenB.priceID);

    const tokenAPrice = getValidTokenPrice(tokenPrices[tokenAPriceId]?.usd);
    const tokenBPrice = getValidTokenPrice(tokenPrices[tokenBPriceId]?.usd);
    const pooledTokenAUsd =
      pooledTokenAAmount !== null && tokenAPrice !== null ? pooledTokenAAmount.multipliedBy(tokenAPrice) : null;
    const pooledTokenBUsd =
      pooledTokenBAmount !== null && tokenBPrice !== null ? pooledTokenBAmount.multipliedBy(tokenBPrice) : null;

    return [
      {
        token: tokenA,
        displayAmount: formatPoolPairAmount(pooledTokenAAmount, {
          decimals: tokenA.decimals,
          isKMB: false,
        }),
        amountUSD: formatOtherPrice(pooledTokenAUsd, { isKMB: false }),
        rawAmountUsd: pooledTokenAUsd?.toFixed() ?? null,
      },
      {
        token: tokenB,
        displayAmount: formatPoolPairAmount(pooledTokenBAmount, {
          decimals: tokenB.decimals,
          isKMB: false,
        }),
        amountUSD: formatOtherPrice(pooledTokenBUsd, { isKMB: false }),
        rawAmountUsd: pooledTokenBUsd?.toFixed() ?? null,
      },
    ];
  }, [positions, tokenPrices]);

  const unclaimed: { rewards: RewardAccum[]; fees: RewardAccum[] } = useMemo(() => {
    if (positions.length === 0) {
      return { rewards: [], fees: [] };
    }

    const rewardTokenList: string[] = [];

    for (let i = 0; i < positions.length; i++) {
      for (let j = 0; j < positions[i].rewards.length; j++) {
        if (!rewardTokenList.includes(positions[i].rewards[j].rewardToken.path))
          rewardTokenList.push(positions[i].rewards[j].rewardToken.path);
        if (rewardTokenList.length >= 4) break;
      }
      if (rewardTokenList.length >= 4) break;
    }

    const rewards = rewardTokenList.reduce<RewardAccum[]>((rewardList, rewardTokenPath) => {
      const rewardToken = tokens.find(item => item.path === rewardTokenPath);
      const tokenPriceId = checkGnotPath(rewardToken?.priceID || "");
      const tokenPrice = getValidTokenPrice(tokenPrices[tokenPriceId]?.usd);
      const rewardAccum = {
        fee: { amount: BigNumber(0), usd: null as BigNumber | null },
        rewards: { amount: BigNumber(0), usd: null as BigNumber | null },
      };
      positions.forEach(position => {
        position.rewards.forEach(rewardInfo => {
          if (rewardInfo.rewardToken.path !== rewardTokenPath) return;
          const group = rewardInfo.rewardToken.rewardType === "SWAP_FEE" ? rewardAccum.fee : rewardAccum.rewards;
          const amount = BigNumber(rewardInfo.claimableAmount || "0");
          const usd = BigNumber(rewardInfo.claimableUsd || "0");
          group.amount = group.amount.plus(amount);
          const amountUsd = usd.isFinite() && !usd.isZero() ? usd : (tokenPrice?.multipliedBy(amount) ?? null);
          if (amountUsd !== null) {
            group.usd = (group.usd ?? BigNumber(0)).plus(amountUsd);
          }
        });
      });

      if (!rewardAccum.fee.amount.isZero()) {
        rewardList.push({
          token: { ...rewardToken!, ...getGnotPath(rewardToken) },
          type: "SWAP_FEE",
          amount: rewardAccum.fee.amount.toFixed(),
          amountUSD: !rewardAccum.fee.usd || rewardAccum.fee.usd.isZero()
            ? "-"
            : formatOtherPrice(rewardAccum.fee.usd, { isKMB: false }),
          rawAmountUsd: rewardAccum.fee.usd?.toFixed() ?? null,
        });
      }
      if (!rewardAccum.rewards.amount.isZero()) {
        rewardList.push({
          token: { ...rewardToken!, ...getGnotPath(rewardToken) },
          type: "STAKING_REWARDS",
          amount: rewardAccum.rewards.amount.toFixed(),
          amountUSD: !rewardAccum.rewards.usd || rewardAccum.rewards.usd.isZero()
            ? "-"
            : formatOtherPrice(rewardAccum.rewards.usd, { isKMB: false }),
          rawAmountUsd: rewardAccum.rewards.usd?.toFixed() ?? null,
        });
      }

      return rewardList;
    }, []);

    return {
      rewards: rewards.filter(item => item.type === "STAKING_REWARDS"),
      fees: rewards.filter(item => item.type === "SWAP_FEE"),
    };
  }, [getGnotPath, positions, tokenPrices, tokens]);

  const totalLiquidityUSD = useMemo(() => {
    if (positions.length === 0) {
      return "-";
    }

    const sum = [...pooledTokenInfos, ...unclaimed.rewards].reduce(
      (total, item) => (item.rawAmountUsd === null ? total : total.plus(item.rawAmountUsd)),
      BigNumber(0),
    );
    const total = sum.isZero() ? null : sum;

    return formatOtherPrice(total, { isKMB: false });
  }, [pooledTokenInfos, positions.length, unclaimed.rewards]);

  return {
    pooledTokenInfos,
    unclaimedRewards: unclaimed.rewards,
    unclaimedFees: unclaimed.fees,
    totalLiquidityUSD,
  };
};
