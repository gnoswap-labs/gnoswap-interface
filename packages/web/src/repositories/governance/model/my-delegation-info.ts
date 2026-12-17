import BigNumber from "bignumber.js";

export interface MyDelegationInfo {
  availableBalance: string;
  claimableGovernanceRewards: ClaimableRewards[];
  claimableGovernanceRewardUsd: string;
  claimableLaunchpadRewards: ClaimableRewards[];
  claimableLaunchpadRewardUsd: string;
  unDelegatedAmount: string;
  withdrawableAmount: string;
  delegatedAmount: string;
  /** Active voting power delegated TO this address by others (incoming, not outgoing). */
  votingPower: string;
}

export const ClaimableRewardType = {
  EMISSION: "EMISSION",
  PROTOCOL_FEE: "PROTOCOL_FEE",
} as const;

export type ClaimableRewardType = (typeof ClaimableRewardType)[keyof typeof ClaimableRewardType];

export interface ClaimableRewards {
  amount: string;
  path: string;
  type: ClaimableRewardType;
}

export const hasPositiveClaimableReward = (rewards: ClaimableRewards[]): boolean =>
  rewards.some(reward => BigNumber(reward.amount || 0).isGreaterThan(0));

export const nullMyDelegationInfo: MyDelegationInfo = {
  availableBalance: "0",
  claimableGovernanceRewards: [],
  claimableGovernanceRewardUsd: "0",
  claimableLaunchpadRewards: [],
  claimableLaunchpadRewardUsd: "0",
  unDelegatedAmount: "0",
  withdrawableAmount: "0",
  delegatedAmount: "0",
  votingPower: "0",
};
