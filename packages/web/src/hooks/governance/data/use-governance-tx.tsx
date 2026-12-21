import { useStore } from "jotai";
import BigNumber from "bignumber.js";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { GNS_TOKEN } from "@common/values/token-constant";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useReferral } from "@hooks/common/use-referral";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { DexEvent } from "@repositories/common";
import { ClaimableRewards } from "@repositories/governance";
import { makeRawTokenAmount } from "@utils/token-utils";

export const useGovernanceTx = () => {
  const { getNextReferralAddress, removeReferrerFromLocalStorage } = useReferral();

  const { t } = useTranslation();
  const { account, walletClient, availNetwork } = useWallet();
  const store = useStore();
  const { governanceRepository } = useGnoswapContext();
  const { tokens, isFetched: isFetchedTokens } = useTokenData(true);
  const gnsToken = useMemo(() => tokens.find(token => token.path === GNS_TOKEN_PATH) ?? GNS_TOKEN, [tokens]);

  const { processTx } = useBroadcastHandler();

  const delegateGNS = (toName: string, toAddress: string, amount: string, emitCallback: () => Promise<void>) => {
    if (!account || !isFetchedTokens) {
      return;
    }

    const unitAmount = makeRawTokenAmount(GNS_TOKEN, amount) || "0";

    const messageData = {
      tokenAAmount: BigNumber(amount).toFormat(),
      tokenASymbol: GNS_TOKEN.symbol,
      target: toName,
    };

    const currentReferralAddress = getNextReferralAddress();

    processTx(
      () =>
        governanceRepository.sendDelegate({
          gnsToken,
          to: toAddress,
          amount: unitAmount,
          referrerAddress: currentReferralAddress,
        }),
      DexEvent.DELEGATE,
      messageData,
      emitCallback,
      removeReferrerFromLocalStorage,
    );
  };

  const undelegateGNS = (fromName: string, fromAddress: string, amount: string, emitCallback: () => Promise<void>) => {
    if (!account) {
      return;
    }

    const unitAmount = makeRawTokenAmount(GNS_TOKEN, amount) || "0";

    const messageData = {
      tokenAAmount: BigNumber(amount).toFormat(),
      tokenASymbol: GNS_TOKEN.symbol,
      target: fromName,
    };

    processTx(
      () =>
        governanceRepository.sendUndelegate({
          to: fromAddress,
          amount: unitAmount,
        }),
      DexEvent.UNDELEGATE,
      messageData,
      emitCallback,
    );
  };

  const collectUndelegated = (amount: string, emitCallback: () => Promise<void>) => {
    if (!account) {
      return;
    }

    const messageData = {
      tokenAAmount: amount,
      tokenASymbol: GNS_TOKEN.symbol,
    };

    processTx(
      () => governanceRepository.sendCollectUndelegated(),
      DexEvent.COLLECT_UNDEL,
      messageData,
      emitCallback,
    );
  };

  const collectReward = (
    usdValue: string,
    claimableGovernanceRewards: ClaimableRewards[],
    claimableLaunchpadRewards: ClaimableRewards[],
    emitCallback: () => Promise<void>,
  ) => {
    if (!account) {
      return;
    }

    const messageData = {
      tokenAAmount: usdValue,
    };

    processTx(
      () => governanceRepository.sendCollectReward(claimableGovernanceRewards, claimableLaunchpadRewards),
      DexEvent.COLLECT_GOV_REWARD,
      messageData,
      emitCallback,
    );
  };

  const proposeTextProposal = (title: string, description: string, emitCallback: () => Promise<void>) => {
    if (!availNetwork || !isCurrentWallet(store, account, walletClient)) {
      return;
    }

    const messageData = {
      target: t("Governance:proposal.type.text"),
    };

    processTx(
      () =>
        governanceRepository.sendProposeText({
          title,
          description,
        }),
      DexEvent.PROPOSE_TEXT,
      messageData,
      emitCallback,
    );
  };

  const proposeCommunityPoolSpendProposal = (
    title: string,
    description: string,
    tokenPath: string,
    toAddress: string,
    amount: string,
    emitCallback: () => Promise<void>,
  ) => {
    if (!availNetwork || !isCurrentWallet(store, account, walletClient)) {
      return;
    }

    const unitAmount = makeRawTokenAmount(GNS_TOKEN, amount) || "0";
    const messageData = {
      target: t("Governance:proposal.type.community"),
    };

    processTx(
      () =>
        governanceRepository.sendProposeCommunityPoolSpend({
          title,
          description,
          tokenPath,
          to: toAddress,
          amount: unitAmount,
        }),
      DexEvent.PROPOSE_COMM_POOL_SPEND,
      messageData,
      emitCallback,
    );
  };

  const proposeParamChangeProposal = (
    title: string,
    description: string,
    variables: {
      pkgPath: string;
      func: string;
      param: string;
    }[],
    emitCallback: () => Promise<void>,
  ) => {
    if (!availNetwork || !isCurrentWallet(store, account, walletClient)) {
      return;
    }

    const messageData = {
      target: t("Governance:proposal.type.paramChange"),
    };

    processTx(
      () =>
        governanceRepository.sendProposeParameterChange({
          title,
          description,
          variables,
        }),
      DexEvent.PROPOSE_PARAM_CHANGE,
      messageData,
      emitCallback,
    );
  };

  const voteProposal = (proposalId: number, voteYes: boolean, emitCallback: () => Promise<void>) => {
    if (!account) {
      return;
    }

    const messageData = {
      target: proposalId.toString(),
      memo0: t(voteYes ? "Governance:vote.yes" : "Governance:vote.no"),
    };

    processTx(
      () =>
        governanceRepository.sendVote({
          proposalId,
          voteYes,
        }),
      DexEvent.VOTE,
      messageData,
      emitCallback,
    );
  };

  const executeProposal = (proposalId: number, emitCallback: () => Promise<void>) => {
    if (!account) {
      return;
    }

    const messageData = {
      target: proposalId.toString(),
    };

    processTx(
      () =>
        governanceRepository.sendExecute({
          proposalId,
        }),
      DexEvent.EXECUTE_PROPOSAL,
      messageData,
      emitCallback,
    );
  };

  const cancelProposal = (proposalId: number, emitCallback: () => Promise<void>) => {
    if (!account) {
      return;
    }

    const messageData = {
      target: proposalId.toString(),
    };

    processTx(
      () =>
        governanceRepository.sendCancel({
          proposalId,
        }),
      DexEvent.CANCEL_PROPOSAL,
      messageData,
      emitCallback,
    );
  };

  return {
    delegateGNS,
    undelegateGNS,
    collectUndelegated,
    collectReward,
    proposeTextProposal,
    proposeCommunityPoolSpendProposal,
    proposeParamChangeProposal,
    voteProposal,
    executeProposal,
    cancelProposal,
  };
};
