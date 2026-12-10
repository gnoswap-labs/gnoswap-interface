import { GNOT_TOKEN, GNS_TOKEN, WUGNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { PositionRewardForTooltip } from "@components/common/reward-tooltip-content/RewardTooltipContent";
import { DisplayRewardType } from "@constants/option.constant";
import { TokenModel } from "@models/token/token-model";
import { PositionRewardsGroupResponse } from "@repositories/position/response";
import { AmountConverter } from "@services/converters/common/amount";

const REWARD_GROUPS = {
  swapFee: "SWAP_FEE",
  internalReward: "INTERNAL_REWARD",
  externalReward: "EXTERNAL_REWARD",
} as const;

/** Reward token metadata by path, including tokens that are not in the token list. */
export const makeRewardTokenMap = (tokens: TokenModel[]): Map<string, TokenModel> =>
  new Map([GNOT_TOKEN, GNS_TOKEN, WUGNOT_TOKEN, XGNS_TOKEN, ...tokens].map(token => [token.path, token]));

/** Display metadata for a delisted reward token, named after its path. */
export const makeFallbackRewardToken = (tokenPath: string): TokenModel => {
  const symbol = tokenPath.split("/").pop() || tokenPath;
  return {
    path: tokenPath,
    priceID: tokenPath,
    type: "GRC20",
    chainId: "",
    createdAt: "",
    name: tokenPath,
    symbol,
    displaySymbol: symbol,
    logoURI: "",
    decimals: 0,
  };
};

export const buildClaimedRewardInfo = (
  claimed: PositionRewardsGroupResponse,
  tokens: TokenModel[],
): Record<DisplayRewardType, PositionRewardForTooltip[]> => {
  const tokenByPath = makeRewardTokenMap(tokens);
  const result: Record<DisplayRewardType, PositionRewardForTooltip[]> = {
    SWAP_FEE: [],
    INTERNAL_REWARD: [],
    EXTERNAL_REWARD: [],
    NONE: [],
  };

  (Object.keys(REWARD_GROUPS) as (keyof typeof REWARD_GROUPS)[]).forEach(group => {
    const rewardType = REWARD_GROUPS[group];
    result[rewardType] = claimed[group].map(item => {
      const knownToken = tokenByPath.get(item.tokenPath);
      const token = knownToken ?? makeFallbackRewardToken(item.tokenPath);

      return {
        rewardType,
        token,
        // Historical USD remains useful even if delisted token decimals are unavailable.
        amount: null,
        usd: null,
        amountExact: knownToken ? AmountConverter.convertSingle(knownToken, item.amount) : null,
        usdExact: item.usdValue,
        accumulatedRewardOf1d: null,
        accumulatedRewardOf1dUsd: null,
      };
    });
  });

  return result;
};
