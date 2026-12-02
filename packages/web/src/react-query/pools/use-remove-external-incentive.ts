import { QueryClient, useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";

import { SendTransactionResponse, WalletResponse } from "@common/clients/wallet-client/protocols";
import { ERROR_VALUE } from "@common/errors/adena";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { DexEvent } from "@repositories/common";

import { QUERY_KEY } from "../query-keys";

type IncentiveRecoveryAction = "REMOVE" | "COLLECT_PENALTY";
type IncentiveRecoveryResponse = WalletResponse<SendTransactionResponse<string[] | null>>;

interface IncentiveRecoveryRequest {
  action: IncentiveRecoveryAction;
  caller: string;
}

/**
 * Refetches the cached views of an incentive whose state a recovery changed: the provider's history across pools and
 * the pool-wide list. Both live under the `poolStakingList` prefix, so each is addressed by its exact key and the
 * lists of other pools are left alone. Lists nobody is subscribed to are refetched too: the app does not refetch stale
 * queries on mount, so an invalidated cache would show the pre-recovery state when its page is opened again.
 */
const refreshIncentiveLists = (queryClient: QueryClient, caller: string, poolPath: string) =>
  Promise.all(
    [caller, poolPath].map(scope =>
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.poolStakingList, scope], exact: true, refetchType: "all" }),
    ),
  );

/** Refetches the provider's GRC20 balances and native GNOT balance, which a recovery pays into and charges a fee to. */
const refreshBalances = (queryClient: QueryClient, caller: string, chainId: string) =>
  Promise.all([
    queryClient.invalidateQueries([QUERY_KEY.tokenBalancesByAddress, caller]),
    queryClient.invalidateQueries([QUERY_KEY.accountGnotTokenBalance, chainId, caller]),
  ]);

/**
 * Removes an ended external incentive, or collects the penalty of one that was already refunded, and follows the
 * transaction through the app's usual lifecycle: the waiting, success, rejected and failed modals, the balances
 * refreshed once the transaction is confirmed, and the incentive lists refreshed once the indexer has reached the
 * transaction's block.
 *
 * A recovery stays pending until that refresh has landed, so the same incentive cannot be claimed again against
 * stale data. A rejected or failed attempt settles at once, which leaves the claim open for a retry.
 *
 * @param claimAmount The claimable amount with its token symbol, as shown in the transaction feedback.
 */
export const useRemoveExternalIncentive = (poolPath: string, incentiveID: string, claimAmount = "") => {
  const queryClient = useQueryClient();
  const { poolRepository } = useGnoswapContext();
  const { account, currentChainId } = useWallet();
  const { getMessage } = useMessage();
  const { enqueueEvent } = useTransactionEventStore();
  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal();
  const { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected } = useBroadcastHandler();

  const address = account?.address;
  // The key is shared by every hook instance, so the claim also stays blocked for a remounted claim button.
  const mutationKey = [QUERY_KEY.removeExternalIncentive, address ?? "", poolPath, incentiveID];
  const isRecoveryPending = useIsMutating({ mutationKey }) > 0;

  const recover = async ({ action, caller }: IncentiveRecoveryRequest): Promise<IncentiveRecoveryResponse | null> => {
    const messageData = { tokenAAmount: claimAmount };

    try {
      broadcastLoading(getMessage(DexEvent.CLAIM_FEE, "pending", messageData));

      const request = { poolPath, incentiveID };
      const response =
        action === "REMOVE"
          ? await poolRepository.removeExternalIncentive(request)
          : await poolRepository.collectExternalIncentivePenalty(request);
      const txHash = response.data?.hash;

      // Settles once the transaction's outcome has been reflected in the caches.
      const { promise: settled, resolve: settle } = Promise.withResolvers<void>();
      if (txHash && (response.code === 0 || response.code === ERROR_VALUE.TRANSACTION_FAILED.status)) {
        enqueueEvent({
          txHash,
          action: DexEvent.CLAIM_FEE,
          visibleEmitResult: true,
          // A refunded GNOT incentive is paid back as WUGNOT, which the receipt check offers to unwrap.
          checkWugnotTransfer: true,
          formatData: () => messageData,
          // The transaction is confirmed: the fee and any payout show on the balances right away.
          onUpdate: async status => {
            try {
              await refreshBalances(queryClient, caller, currentChainId);
            } finally {
              // A failed transaction changed nothing else, so there is nothing left to wait for.
              if (status !== "SUCCESS") {
                settle();
              }
            }
          },
          // The indexer has reached the transaction's block, so the lists and balances it serves are current.
          onEmit: async status => {
            try {
              await Promise.all([
                status === "SUCCESS" ? refreshIncentiveLists(queryClient, caller, poolPath) : undefined,
                refreshBalances(queryClient, caller, currentChainId),
              ]);
            } finally {
              settle();
            }
          },
        });
      } else {
        settle();
      }

      if (response.code === 0) {
        broadcastSuccess(getMessage(DexEvent.CLAIM_FEE, "success", messageData, txHash));
        openTransactionConfirmModal();
        await settled;
      } else if (response.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
        broadcastRejected(getMessage(DexEvent.CLAIM_FEE, "error", messageData));
        openTransactionConfirmModal();
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        openTransactionConfirmModal();
      }

      return response;
    } catch (error) {
      console.error(`Failed to ${action} external incentive ${incentiveID} of ${poolPath}`, error);
      broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      openTransactionConfirmModal();
      return null;
    }
  };

  const { mutateAsync } = useMutation({
    mutationKey,
    // The wallet answers on its own, so a recovery must not wait for the browser to report being online.
    networkMode: "always",
    mutationFn: recover,
  });

  const startRecovery = async (action: IncentiveRecoveryAction) => {
    if (!address || !poolPath || !incentiveID || queryClient.isMutating({ mutationKey }) > 0) {
      return null;
    }

    return mutateAsync({ action, caller: address });
  };

  const removeExternalIncentive = () => startRecovery("REMOVE");
  const collectExternalIncentivePenalty = () => startRecovery("COLLECT_PENALTY");

  return { removeExternalIncentive, collectExternalIncentivePenalty, isRecoveryPending };
};
