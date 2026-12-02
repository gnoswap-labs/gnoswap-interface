import { useStore } from "jotai";
import BigNumber from "bignumber.js";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { WalletResponse } from "@common/clients/wallet-client/protocols";
import { ERROR_VALUE } from "@common/errors/adena";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { GNS_TOKEN } from "@common/values/token-constant";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useReferral } from "@hooks/common/use-referral";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { DexEvent, DexEventType } from "@repositories/common";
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
  const { getMessage } = useMessage();

  const [openedConfirmModal] = useState(false);
  const { enqueueEvent } = useTransactionEventStore();
  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal();
  const { broadcastSuccess, broadcastLoading, broadcastError, broadcastRejected } = useBroadcastHandler();

  usePreventScroll(openedConfirmModal);

  const processTx = (
    func: () => Promise<
      WalletResponse<{
        hash: string;
      }>
    >,
    eventType: DexEventType,
    messageData: {
      tokenASymbol?: string;
      tokenBSymbol?: string;
      tokenAAmount?: string;
      tokenBAmount?: string;
      target?: string;
      memo0?: string;
    },
    formatData: (result: string[] | null) => {
      tokenASymbol?: string;
      tokenBSymbol?: string;
      tokenAAmount?: string;
      tokenBAmount?: string;
      target?: string;
      memo0?: string;
    },
    emitCallback?: () => Promise<void>,
    onSuccess?: () => void,
  ) => {
    broadcastLoading(getMessage(eventType, "pending", messageData));
    openTransactionConfirmModal();

    func()
      .then(response => {
        if (response?.code === 0 || response?.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
          enqueueEvent({
            txHash: response?.data?.hash,
            action: eventType,
            checkWugnotTransfer: true,
            formatData,
            visibleEmitResult: true,
            onEmit: async () => {
              if (emitCallback) await emitCallback();
            },
          });
        }

        if (response?.code === 0) {
          openTransactionConfirmModal();
          broadcastSuccess(getMessage(eventType, "success", messageData, response.data?.hash));

          if (onSuccess) {
            onSuccess();
          }
        } else if (
          response?.code === ERROR_VALUE.TRANSACTION_REJECTED.status // 4000
        ) {
          broadcastRejected(getMessage(eventType, "error", messageData));
          openTransactionConfirmModal();
        } else {
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
          openTransactionConfirmModal();
        }
      })
      .catch(e => {
        console.warn(`Something wrong in ${eventType}: ${e}`);
      });
  };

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
      response => {
        if (!response) {
          return messageData;
        }
        // TODO : use tx data
        return {
          ...messageData,
          // tokenAAmount: response[0],
        };
      },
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
      response => {
        if (!response) {
          return messageData;
        }
        // TODO : use tx data
        return {
          ...messageData,
          // tokenAAmount: response[0],
        };
      },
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
      response => {
        if (!response) return messageData;
        return messageData;
      },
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
      () => messageData,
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
      () => messageData,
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
      () => messageData,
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
      () => messageData,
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
      () => messageData,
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
      () => messageData,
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
      () => messageData,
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
