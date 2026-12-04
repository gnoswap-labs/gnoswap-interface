import { QueryClient, useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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

interface PendingRecovery {
  txHash: string;
  caller: string;
  indexed: boolean;
  needsRetry: boolean;
}

const CONFIRMATION_DEADLINE = 60_000;
const REFRESH_DEADLINE = 10_000;

async function beforeDeadline(operation: Promise<unknown>, timeout: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation.then(() => true),
      new Promise<boolean>(resolve => {
        timer = setTimeout(() => resolve(false), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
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
      queryClient.invalidateQueries(
        { queryKey: [QUERY_KEY.poolStakingList, scope], exact: true, refetchType: "all" },
        { throwOnError: true },
      ),
    ),
  );

/** Refetches the provider's GRC20 balances and native GNOT balance, which a recovery pays into and charges a fee to. */
const refreshBalances = (queryClient: QueryClient, caller: string, chainId: string) =>
  Promise.all([
    queryClient.invalidateQueries([QUERY_KEY.tokenBalancesByAddress, caller]),
    queryClient.invalidateQueries([QUERY_KEY.accountGnotTokenBalance, chainId, caller]),
  ]);

/**
 * Tracks wallet submission separately from cache synchronization. A bounded wait never makes an accepted,
 * unverified transaction claimable again: its QueryClient-scoped record survives remounts until confirmation
 * and a successful history refresh. Retrying that record only reads status and caches, never sends a transaction.
 */
export const useRemoveExternalIncentive = (poolPath: string, incentiveID: string, claimAmount = "") => {
  const queryClient = useQueryClient();
  const { poolRepository, eventStore, statusRepository } = useGnoswapContext();
  const { account, currentChainId } = useWallet();
  const { getMessage } = useMessage();
  const { enqueueEvent } = useTransactionEventStore();
  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal();
  const { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected } = useBroadcastHandler();

  const address = account?.address;
  const mutationKey = [QUERY_KEY.removeExternalIncentive, currentChainId, address ?? "", poolPath, incentiveID];
  // This client-only record must outlive both the bounded mutation and its mounted observers.
  const { data: pendingRecovery } = useQuery<PendingRecovery | null>({
    queryKey: mutationKey,
    initialData: null,
    enabled: false,
    cacheTime: Infinity,
  });
  const pendingMutations = useIsMutating({ mutationKey });
  const isRecoveryPending = pendingMutations > 0 || !!pendingRecovery;
  const canRetryRecovery = !!pendingRecovery?.needsRetry && pendingMutations === 0;

  const updateRecovery = (txHash: string, update: (pending: PendingRecovery) => PendingRecovery | null) =>
    queryClient.setQueryData<PendingRecovery | null>(mutationKey, current =>
      current?.txHash === txHash ? update(current) : current,
    );

  const reconcile = async (pending: PendingRecovery) => {
    if (!pending.indexed) {
      await eventStore.updatePendingEvents();
      const current = queryClient.getQueryData<PendingRecovery | null>(mutationKey);
      if (!current || current.txHash !== pending.txHash) return;

      if (!current.indexed) {
        const event = eventStore.getEvent(pending.txHash);
        if (event?.status === "FAILED") {
          updateRecovery(pending.txHash, () => null);
          return;
        }
        if (event?.status !== "SUCCESS" || event.emitNumber === null) return;

        const sync = await statusRepository.getSyncInfo();
        if (sync.height < event.emitNumber) return;
        updateRecovery(pending.txHash, state => ({ ...state, indexed: true }));
      }
    }

    await Promise.all([
      refreshIncentiveLists(queryClient, pending.caller, poolPath),
      refreshBalances(queryClient, pending.caller, currentChainId),
    ]);
    updateRecovery(pending.txHash, () => null);
  };

  const { mutateAsync: retrySynchronization } = useMutation({
    mutationKey: [...mutationKey, "refresh"],
    networkMode: "always",
    mutationFn: async () => {
      const pending = queryClient.getQueryData<PendingRecovery | null>(mutationKey);
      if (!pending) return;
      try {
        await beforeDeadline(reconcile(pending), REFRESH_DEADLINE);
      } catch (error) {
        // A read failure is not a failed transaction. Keep the record available for a cache-only retry.
        console.error("Failed to synchronize incentive recovery", error);
      }
    },
  });

  const recover = async ({ action, caller }: IncentiveRecoveryRequest): Promise<IncentiveRecoveryResponse | null> => {
    const messageData = { tokenAAmount: claimAmount };
    // Allocate before the wallet call, using APIs available in older module-capable browsers.
    let settle!: () => void;
    const settled = new Promise<void>(resolve => {
      settle = resolve;
    });

    try {
      broadcastLoading(getMessage(DexEvent.CLAIM_FEE, "pending", messageData));
      const request = { poolPath, incentiveID };
      const response =
        action === "REMOVE"
          ? await poolRepository.removeExternalIncentive(request)
          : await poolRepository.collectExternalIncentivePenalty(request);
      const txHash = response.data?.hash;

      if (txHash && (response.code === 0 || response.code === ERROR_VALUE.TRANSACTION_FAILED.status)) {
        if (response.code === 0) {
          queryClient.setQueryData<PendingRecovery>(mutationKey, { txHash, caller, indexed: false, needsRetry: false });
        }
        enqueueEvent({
          txHash,
          action: DexEvent.CLAIM_FEE,
          visibleEmitResult: true,
          checkWugnotTransfer: true,
          formatData: () => messageData,
          onUpdate: async status => {
            if (status !== "SUCCESS") {
              updateRecovery(txHash, () => null);
              settle();
            }
            await refreshBalances(queryClient, caller, currentChainId);
          },
          onEmit: async status => {
            if (status !== "SUCCESS") {
              updateRecovery(txHash, () => null);
              settle();
              await refreshBalances(queryClient, caller, currentChainId);
              return;
            }

            updateRecovery(txHash, state => ({ ...state, indexed: true }));
            try {
              await Promise.all([
                refreshIncentiveLists(queryClient, caller, poolPath),
                refreshBalances(queryClient, caller, currentChainId),
              ]);
              updateRecovery(txHash, () => null);
            } catch (error) {
              updateRecovery(txHash, state => ({ ...state, needsRetry: true }));
              console.error("Failed to refresh indexed incentive recovery", error);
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
        if (!(await beforeDeadline(settled, CONFIRMATION_DEADLINE)) && txHash) {
          updateRecovery(txHash, state => ({ ...state, needsRetry: true }));
          // Refresh once at the deadline, but fresh pre-confirmation data alone cannot release the send guard.
          try {
            await beforeDeadline(
              Promise.all([
                refreshIncentiveLists(queryClient, caller, poolPath),
                refreshBalances(queryClient, caller, currentChainId),
              ]),
              REFRESH_DEADLINE,
            );
          } catch (error) {
            console.error("Failed to refresh pending incentive recovery", error);
          }
        }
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
    networkMode: "always",
    mutationFn: recover,
  });

  const startRecovery = async (action: IncentiveRecoveryAction) => {
    if (
      !address ||
      !poolPath ||
      !incentiveID ||
      queryClient.isMutating({ mutationKey }) > 0 ||
      queryClient.getQueryData<PendingRecovery | null>(mutationKey)
    ) {
      return null;
    }
    return mutateAsync({ action, caller: address });
  };

  const retryRecovery = () => {
    if (!canRetryRecovery || queryClient.isMutating({ mutationKey }) > 0) return;
    return retrySynchronization();
  };
  const removeExternalIncentive = () => startRecovery("REMOVE");
  const collectExternalIncentivePenalty = () => startRecovery("COLLECT_PENALTY");

  return {
    removeExternalIncentive,
    collectExternalIncentivePenalty,
    isRecoveryPending,
    canRetryRecovery,
    retryRecovery,
  };
};
