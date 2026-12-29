import { useAtomValue, useStore } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { WalletClient } from "@common/clients/wallet-client";
import { AccountInfo } from "@common/clients/wallet-client/protocols";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { useSnackbar } from "@hooks/common/use-snackbar";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import {
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
} from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import {
  isInsufficientClaimBalance,
  isPortfolioClaimOutOfGas,
  PortfolioClaimError,
  preparePortfolioClaim,
} from "@services/portfolio-claim/portfolio-claim";
import { CommonState, WalletState } from "@states/index";
import { makeRandomId } from "@utils/common";
import { formatOtherPrice } from "@utils/new-number-utils";
import { toTxOutcome } from "@utils/tx-outcome";
import { showTransactionApprovalModal, withGasFee } from "@utils/transaction-utils";
import {
  captureRewardRefreshTargets,
  createRewardRefreshScheduler,
  RewardRefreshScheduler,
  RewardRefreshTarget,
  rewardTargetDecreased,
} from "./portfolio-reward-refresh";

const CLAIM_CONFIRMATION_TIMEOUT_MS = 60_000;
const RECEIPT_POLL_INTERVAL_MS = 1_000;
const BACKGROUND_RECEIPT_POLL_INTERVAL_MS = 30_000;
const DETACHED_RECEIPT_POLL_TIMEOUT_MS = 10 * 60_000;

class ClaimConfirmationPending extends Error {
  constructor(readonly txHash: string) {
    super("The claim is still awaiting confirmation");
    this.name = "ClaimConfirmationPending";
  }
}

interface PendingClaim {
  txHash: string;
  recheck: () => Promise<void>;
  snackbarId?: number;
}

type RewardRefreshSession = {
  targets: RewardRefreshTarget[];
  scheduler: RewardRefreshScheduler;
};

const rewardQueryKey = (chainId: string, address: string, section: PortfolioRewardSectionType) =>
  [QUERY_KEY.portfolioRewards, chainId, address, section, "", true] as const;

export function usePortfolioClaim() {
  const account = useAtomValue(WalletState.account);
  const walletClient = useAtomValue(WalletState.client);
  const store = useStore();
  const { currentChainId, rpcProvider, transactionService, eventStore, statusRepository } = useGnoswapContext();
  const queryClient = useQueryClient();
  const { beginBroadcast } = useBroadcastHandler();
  const { closeModal } = useTransactionConfirmModal();
  const { enqueue, dequeue } = useSnackbar();
  const { enqueueEvent } = useTransactionEventStore();
  const { getMessage } = useMessage();
  const [isClaiming, setIsClaiming] = useState(false);
  const busy = useRef(false);
  const pendingClaims = useRef(new Map<string, PendingClaim>());
  const lateLimits = useRef(new Set<ReadonlySet<string>>());
  const refreshSessions = useRef(new Set<RewardRefreshSession>());
  const refreshMounted = useRef(false);
  const [refreshingTargetIds, setRefreshingTargetIds] = useState<ReadonlySet<string>>(() => new Set());

  const publishRefreshState = useCallback(() => {
    const refreshing = new Set<string>();
    for (const session of refreshSessions.current) {
      if (session.scheduler.phase === "done") {
        refreshSessions.current.delete(session);
        continue;
      }
      session.scheduler.remaining.forEach(id => refreshing.add(id));
    }
    if (refreshMounted.current) setRefreshingTargetIds(refreshing);
  }, []);

  useEffect(() => {
    refreshMounted.current = true;
    setRefreshingTargetIds(new Set());
    const identity = account?.address && account.chainId
      ? { address: account.address, chainId: account.chainId }
      : null;
    const cancelForChangedWallet = () => {
      if (identity?.chainId === currentChainId && isCurrentWallet(store, identity, walletClient)) return;
      for (const session of refreshSessions.current) session.scheduler.cancel();
      refreshSessions.current.clear();
      publishRefreshState();
    };
    const unsubscribeAccount = store.sub(WalletState.account, cancelForChangedWallet);
    const unsubscribeClient = store.sub(WalletState.client, cancelForChangedWallet);
    const unsubscribeQueries = queryClient.getQueryCache().subscribe(event => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      const key = event.query.queryKey;
      if (key[0] !== QUERY_KEY.portfolioRewards || key[1] !== currentChainId ||
          key[2] !== identity?.address || key[4] !== "" || key[5] !== true) return;
      const data = event.query.state.data as PortfolioRewardsModel | null | undefined;
      for (const session of refreshSessions.current) {
        for (const target of session.targets) {
          if (target.section !== key[3] || !session.scheduler.remaining.has(target.id)) continue;
          if (rewardTargetDecreased(target, data)) session.scheduler.resolve(target.id);
          else if (data != null) session.scheduler.observe(target.id);
        }
      }
    });
    cancelForChangedWallet();
    return () => {
      refreshMounted.current = false;
      unsubscribeAccount();
      unsubscribeClient();
      unsubscribeQueries();
      for (const session of refreshSessions.current) session.scheduler.cancel();
      refreshSessions.current.clear();
    };
  }, [account?.address, account?.chainId, currentChainId, walletClient, store, queryClient, publishRefreshState]);

  useEffect(() => () => { lateLimits.current.clear(); }, []);

  const claim = useCallback(async (
    targets: PortfolioRewardClaimTarget[],
    options?: { usdValue?: string | null; subject?: string; claimAll?: boolean },
  ) => {
    if (busy.current) throw new PortfolioClaimError("wallet", "A claim is already in progress");
    const keys = targets.map(target => JSON.stringify([currentChainId, account?.address, target.id]));
    const consumeLateLimit = () => {
      let found = false;
      for (const limit of lateLimits.current) {
        if (!keys.some(key => limit.has(key))) continue;
        lateLimits.current.delete(limit);
        found = true;
      }
      return found && options?.claimAll;
    };
    if (consumeLateLimit()) return { status: "limit" as const };
    const showPending = (claim: PendingClaim) => {
      if (!isCurrentWallet(store, account, walletClient)) return;
      if (claim.snackbarId !== undefined) dequeue(claim.snackbarId);
      claim.snackbarId = makeRandomId();
      enqueue({ txHash: claim.txHash }, { id: claim.snackbarId, type: "pending", timeout: 0 });
    };
    const pendingClaim = keys.map(key => pendingClaims.current.get(key)).find(Boolean);
    if (pendingClaim) {
      await pendingClaim.recheck();
      if (consumeLateLimit()) return { status: "limit" as const };
      const unresolved = keys.map(key => pendingClaims.current.get(key)).find(Boolean);
      if (unresolved) {
        showPending(unresolved);
        throw new ClaimConfirmationPending(unresolved.txHash);
      }
      // This click only recovered receipts. Never broadcast the stale selection.
      return { status: "rechecked" as const };
    }
    for (const session of refreshSessions.current) {
      if (targets.some(target => session.scheduler.remaining.has(target.id))) {
        throw new PortfolioClaimError("wallet", "The selected rewards are still updating");
      }
    }
    busy.current = true;
    setIsClaiming(true);
    const feedback = beginBroadcast();
    const amount = options?.usdValue == null ? undefined : formatOtherPrice(options.usdValue, { isKMB: false });
    const claimDescription = amount && options?.subject ? `${amount} · ${options.subject}` : amount ?? options?.subject;
    const messageData = { tokenAAmount: claimDescription ?? "—" };
    const event = DexEvent.CLAIM_FEE;
    const pendingMessage = getMessage(event, "pending", messageData);
    let pendingModal: ReturnType<typeof feedback.broadcastLoading> | null = null;
    let stopTracking: (() => void) | undefined;
    let trackingStarted = false;
    let walletSubmissionStarted = false;
    const canUseModal = () => store.get(CommonState.transactionModalData) === pendingModal;
    const showPendingModal = () => {
      if (canUseModal()) pendingModal = feedback.broadcastLoading(pendingMessage);
    };
    const closePendingModal = () => {
      if (pendingModal && canUseModal()) closeModal();
    };
    // An accepted claim can still report through transaction tracking when another modal owns the slot.
    const canShowResult = () => canUseModal() && (!trackingStarted || pendingModal !== null);

    try {
      if (!account || !walletClient || !rpcProvider || account.chainId !== currentChainId) {
        throw new PortfolioClaimError("wallet", "Connect a wallet on the active chain to claim rewards");
      }
      const rewardTargets = captureRewardRefreshTargets(targets, section =>
        queryClient.getQueryData<PortfolioRewardsModel | null>(rewardQueryKey(currentChainId, account.address, section)),
      );
      const requireCurrentWallet = (wallet: WalletClient) => {
        if (!isCurrentWallet(store, account, wallet)) {
          throw new PortfolioClaimError("wallet", "The connected wallet or network changed");
        }
      };
      const currentAccount = async (wallet: WalletClient): Promise<AccountInfo> => {
        requireCurrentWallet(wallet);
        const response = await wallet.getAccount();
        if (response.status !== "success" || !response.data) {
          throw new PortfolioClaimError("wallet", response.message || "Unable to read the connected wallet");
        }
        if (response.data.address !== account.address || response.data.chainId !== currentChainId ||
            !isCurrentWallet(store, account, wallet)) {
          throw new PortfolioClaimError("wallet", "The connected wallet or network changed");
        }
        return response.data;
      };

      const signer = await currentAccount(walletClient);
      let preflight = await preparePortfolioClaim({
        targets, account: signer, provider: rpcProvider, transactionService, claimAll: options?.claimAll,
      });
      if (preflight.status === "limit") return { status: "limit" as const };
      requireCurrentWallet(walletClient);

      if (walletClient.getWalletType() === "SOCIAL_WALLET") {
        await currentAccount(walletClient);
        // The approval modal allows editing the memo. If it changes, remeasure
        // that exact transaction and ask again if its displayed fee changed.
        while (preflight.status === "ready") {
          const prepared = preflight.claim;
          const approved = await showTransactionApprovalModal(
            withGasFee(prepared.document, prepared.gasWanted, prepared.gasFee),
          );
          if (!approved) throw new PortfolioClaimError("rejected", "Transaction rejected");
          requireCurrentWallet(walletClient);
          if (approved.memo === prepared.document.memo) break;
          preflight = await preparePortfolioClaim({
            targets,
            account: signer,
            provider: rpcProvider,
            transactionService,
            claimAll: options?.claimAll,
            memo: approved.memo,
          });
          if (preflight.status === "limit") return { status: "limit" as const };
          if (preflight.claim.gasWanted === prepared.gasWanted && preflight.claim.gasFee === prepared.gasFee) break;
        }
      } else {
        showPendingModal();
        await walletClient.addEstablishedSite("Gnoswap");
      }

      await currentAccount(walletClient);
      const prepared = preflight.claim;
      // Subscribe before opening the wallet: it can answer after a network
      // round trip, when a different store already owns the active poller.
      let detached = false;
      const tracking: { hash?: string } = {};
      let receiptTimer: number | undefined;
      let receiptDeadline: number | undefined;
      let uiTimedOut = false;
      let polling = false;
      let stopped = false;
      const pollCapturedStore = async (manual = false) => {
        const trackedHash = tracking.hash;
        if (polling || (stopped && !manual) || !trackedHash) return;
        polling = true;
        try {
          await eventStore.updatePendingEvents();
          const tracked = eventStore.getEvent(trackedHash);
          if (!tracked) {
            stopTracking?.();
          } else if (tracked.emitNumber !== null) {
            const sync = await statusRepository.getSyncInfo().catch(() => null);
            if (sync?.height && sync.height >= tracked.emitNumber) await eventStore.emitEvent(trackedHash);
          }
        } catch (error) {
          console.warn("Could not poll detached claim", error);
        } finally {
          polling = false;
        }
      };
      const startDetachedPolling = () => {
        if (!detached || !tracking.hash || receiptTimer !== undefined || stopped) return;
        receiptTimer = window.setInterval(
          () => { void pollCapturedStore(); },
          uiTimedOut ? BACKGROUND_RECEIPT_POLL_INTERVAL_MS : RECEIPT_POLL_INTERVAL_MS,
        );
        receiptDeadline = window.setTimeout(() => stopTracking?.(), DETACHED_RECEIPT_POLL_TIMEOUT_MS);
        void pollCapturedStore();
      };
      const updateReceiptPolling = () => {
        if (store.get(WalletState.account)?.chainId !== currentChainId) {
          detached = true;
          startDetachedPolling();
        }
      };
      const unsubscribe = store.sub(WalletState.account, updateReceiptPolling);
      stopTracking = () => {
        stopped = true;
        unsubscribe();
        if (receiptTimer !== undefined) window.clearInterval(receiptTimer);
        if (receiptDeadline !== undefined) window.clearTimeout(receiptDeadline);
      };
      updateReceiptPolling();

      walletSubmissionStarted = true;
      const response = await walletClient.sendTransaction({
        messages: prepared.messages,
        gasWanted: prepared.gasWanted,
        gasFee: prepared.gasFee,
        memo: prepared.document.memo,
      });
      const outcome = toTxOutcome(response);
      if (outcome.kind === "rejected" || response.type === "TRANSACTION_REJECTED") {
        throw new PortfolioClaimError("rejected", response.message || "Transaction rejected");
      }
      if (outcome.kind === "unknown") {
        throw new PortfolioClaimError("unknown", response.message || "The wallet did not answer in time");
      }
      if (outcome.kind === "error") {
        const message = response.message || "Transaction was not accepted";
        const insufficient = isInsufficientClaimBalance(message);
        if (options?.claimAll && !insufficient && isPortfolioClaimOutOfGas(message)) {
          closePendingModal();
          return { status: "limit" as const };
        }
        throw new PortfolioClaimError(insufficient ? "insufficient" : "wallet", message);
      }

      const txHash = outcome.txHash;
      tracking.hash = txHash;
      const pending: PendingClaim = {
        txHash,
        recheck: async () => {
          if (stopped) await pollCapturedStore(true);
        },
      };
      keys.forEach(key => pendingClaims.current.set(key, pending));
      if (isCurrentWallet(store, account, walletClient)) showPendingModal();
      else closePendingModal();
      const refreshRelated = async () => {
        await Promise.all([
          QUERY_KEY.positions,
          QUERY_KEY.positionRewards,
          QUERY_KEY.positionSummary,
          QUERY_KEY.positionDetail,
          QUERY_KEY.tokenBalancesByAddress,
          QUERY_KEY.accountGnotTokenBalance,
          QUERY_KEY.governanceMyDelegation,
          QUERY_KEY.governanceMyDelegates,
          QUERY_KEY.launchpadParticipationInfos,
        ].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      };
      const rewardTargetIds = new Set(rewardTargets.map(target => target.id));
      const refreshRewards = async (remaining: ReadonlySet<string>, indexed = false) => {
        const sections = new Set<PortfolioRewardSectionType>();
        for (const target of rewardTargets) {
          if (remaining.has(target.id)) sections.add(target.section);
        }
        await Promise.all([...sections].map(async section => {
          const filters = { queryKey: rewardQueryKey(currentChainId, account.address, section), exact: true };
          // Do not join a request that started before the indexer caught up.
          if (indexed) await queryClient.cancelQueries(filters);
          await queryClient.invalidateQueries(
            indexed ? { ...filters, refetchType: "all" } : filters,
            { cancelRefetch: false, throwOnError: true },
          ).catch(error => console.warn("Could not refresh confirmed claim rewards", error));
        }));
      };
      let reconciliationStarted = false;
      const reconcileRewards = () => {
        if (reconciliationStarted) return;
        reconciliationStarted = true;
        if (!refreshMounted.current || !isCurrentWallet(store, account, walletClient)) {
          void refreshRewards(rewardTargetIds);
          return;
        }
        const scheduler = createRewardRefreshScheduler(rewardTargetIds, refreshRewards, publishRefreshState);
        // Do not let reconciliation join a section read started before this receipt.
        for (const section of new Set(rewardTargets.map(target => target.section))) {
          void queryClient.cancelQueries({ queryKey: rewardQueryKey(currentChainId, account.address, section), exact: true });
        }
        refreshSessions.current.add({ targets: rewardTargets, scheduler });
        scheduler.start();
      };
      let confirmationHandled = false;
      const confirmation = new Promise<"success" | "failed" | "limit" | "pending">(resolve => {
        const timeout = window.setTimeout(() => {
          uiTimedOut = true;
          resolve("pending");
        }, CLAIM_CONFIRMATION_TIMEOUT_MS);
        enqueueEvent({
          txHash,
          action: event,
          checkWugnotTransfer: true,
          requireMountedScope: true,
          formatData: () => messageData,
          onUpdate: async (status, _data, errorType) => {
            if (status === "PENDING" || confirmationHandled) return;
            confirmationHandled = true;
            window.clearTimeout(timeout);
            keys.forEach(key => {
              if (pendingClaims.current.get(key) === pending) pendingClaims.current.delete(key);
            });
            if (pending.snackbarId !== undefined) dequeue(pending.snackbarId);
            if (status === "SUCCESS") {
              reconcileRewards();
              void refreshRelated().catch(error => console.warn("Could not refresh confirmed claim", error));
              resolve("success");
            } else {
              const isLimit = options?.claimAll && (errorType === "/std.OutOfGasError" ||
                (!errorType && isPortfolioClaimOutOfGas(response.message)));
              if (isLimit && uiTimedOut && refreshMounted.current) lateLimits.current.add(new Set(keys));
              resolve(isLimit ? "limit" : "failed");
            }
          },
          onEmit: async status => {
            if (status === "SUCCESS") {
              // The receipt's UI-scoped retries may already have stopped.
              void refreshRewards(rewardTargetIds, true);
              void refreshRelated().catch(error => console.warn("Could not refresh indexed claim", error));
            }
            stopTracking?.();
          },
        });
      });
      trackingStarted = true;
      startDetachedPolling();
      const confirmationStatus = await confirmation;
      if (confirmationStatus === "pending") {
        uiTimedOut = true;
        if (receiptTimer !== undefined) {
          window.clearInterval(receiptTimer);
          receiptTimer = window.setInterval(() => { void pollCapturedStore(); }, BACKGROUND_RECEIPT_POLL_INTERVAL_MS);
        }
        closePendingModal();
        showPending(pending);
        throw new ClaimConfirmationPending(txHash);
      }
      if (confirmationStatus === "limit") {
        closePendingModal();
        return { status: "limit" as const };
      }
      if (confirmationStatus === "failed") {
        throw new PortfolioClaimError("confirmation", "The claim failed on chain");
      }
      if (isCurrentWallet(store, account, walletClient) && canShowResult()) {
        feedback.broadcastSuccess(getMessage(event, "success", messageData, txHash));
      } else {
        closePendingModal();
      }
      return { status: "success" as const };
    } catch (error) {
      if (options?.claimAll && walletSubmissionStarted && !(error instanceof PortfolioClaimError) &&
          !(error instanceof ClaimConfirmationPending) && isPortfolioClaimOutOfGas(error)) {
        closePendingModal();
        return { status: "limit" as const };
      }
      if (trackingStarted && !isCurrentWallet(store, account, walletClient)) {
        closePendingModal();
      } else if (!(error instanceof ClaimConfirmationPending) && canShowResult()) {
        if (error instanceof PortfolioClaimError && error.kind === "rejected") {
          feedback.broadcastRejected(getMessage(event, "error", messageData));
        } else if (error instanceof PortfolioClaimError && error.kind === "unknown") {
          feedback.broadcastError(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
        } else if (error instanceof PortfolioClaimError && error.kind === "insufficient") {
          feedback.broadcastError({ ...BROADCAST_ERROR_VALUE.DEFAULT, title: "common:btn.insuffiBal" });
        } else if (!walletSubmissionStarted) {
          feedback.broadcastError({
            type: "CLAIM_PREFLIGHT",
            title: "Modal:confirm.claimError.preflight.title",
            description: "Modal:confirm.claimError.preflight.desc",
          });
        } else {
          feedback.broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        }
      }
      throw error;
    } finally {
      if (!trackingStarted) stopTracking?.();
      busy.current = false;
      setIsClaiming(false);
    }
  }, [
    account,
    walletClient,
    currentChainId,
    rpcProvider,
    transactionService,
    eventStore,
    statusRepository,
    queryClient,
    store,
    beginBroadcast,
    closeModal,
    enqueue,
    dequeue,
    enqueueEvent,
    getMessage,
    publishRefreshState,
  ]);

  return {
    claim,
    isClaiming,
    refreshingTargetIds,
  };
}
