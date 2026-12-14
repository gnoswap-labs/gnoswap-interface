import { useAtomValue, useStore } from "jotai";
import { useCallback, useRef, useState } from "react";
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
import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { PortfolioClaimError, preparePortfolioClaim } from "@services/portfolio-claim/portfolio-claim";
import { CommonState, WalletState } from "@states/index";
import { makeRandomId } from "@utils/common";
import { formatOtherPrice } from "@utils/new-number-utils";
import { toTxOutcome } from "@utils/tx-outcome";
import { showTransactionApprovalModal, withGasFee } from "@utils/transaction-utils";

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

  const claim = useCallback(async (
    targets: PortfolioRewardClaimTarget[],
    options?: { usdValue?: string | null; subject?: string },
  ) => {
    if (busy.current) throw new PortfolioClaimError("wallet", "A claim is already in progress");
    const keys = targets.map(target => JSON.stringify([currentChainId, account?.address, target.id]));
    const showPending = (claim: PendingClaim) => {
      if (!isCurrentWallet(store, account, walletClient)) return;
      if (claim.snackbarId !== undefined) dequeue(claim.snackbarId);
      claim.snackbarId = makeRandomId();
      enqueue({ txHash: claim.txHash }, { id: claim.snackbarId, type: "pending", timeout: 0 });
    };
    const pendingClaim = keys.map(key => pendingClaims.current.get(key)).find(Boolean);
    if (pendingClaim) {
      await pendingClaim.recheck();
      const unresolved = keys.map(key => pendingClaims.current.get(key)).find(Boolean);
      if (unresolved) {
        showPending(unresolved);
        throw new ClaimConfirmationPending(unresolved.txHash);
      }
      // This click only recovered receipts. Never broadcast the stale selection.
      return { status: "rechecked" as const };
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
      let preflight = await preparePortfolioClaim({ targets, account: signer, provider: rpcProvider, transactionService });
      if (preflight.status === "limit") return { status: "limit" as const };
      requireCurrentWallet(walletClient);

      if (walletClient.getWalletType() === "SOCIAL_WALLET") {
        await currentAccount(walletClient);
        // The approval modal allows editing the memo. If it changes, remeasure
        // that exact transaction and ask again if its displayed fee changed.
        while (preflight.status === "ready") {
          const prepared = preflight.claim;
          const approved = await showTransactionApprovalModal(withGasFee(prepared.document, prepared.gasWanted, prepared.gasFee));
          if (!approved) throw new PortfolioClaimError("rejected", "Transaction rejected");
          requireCurrentWallet(walletClient);
          if (approved.memo === prepared.document.memo) break;
          preflight = await preparePortfolioClaim({
            targets,
            account: signer,
            provider: rpcProvider,
            transactionService,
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
      if (outcome.kind === "error") {
        const message = response.message || "Transaction was not accepted";
        const feeInsufficient = /insufficient[\s\w-]*fees?|fees?[\s\w-]*insufficient/i.test(message);
        throw new PortfolioClaimError(feeInsufficient ? "fee" : "wallet", message);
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
      const refresh = async () => {
        await Promise.all([
          QUERY_KEY.portfolioRewards,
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
      const confirmation = new Promise<"success" | "failed" | "pending">(resolve => {
        const timeout = window.setTimeout(() => resolve("pending"), CLAIM_CONFIRMATION_TIMEOUT_MS);
        enqueueEvent({
          txHash,
          action: event,
          checkWugnotTransfer: true,
          requireMountedScope: true,
          formatData: () => messageData,
          onUpdate: async status => {
            if (status === "PENDING") return;
            window.clearTimeout(timeout);
            keys.forEach(key => {
              if (pendingClaims.current.get(key) === pending) pendingClaims.current.delete(key);
            });
            if (pending.snackbarId !== undefined) dequeue(pending.snackbarId);
            if (status === "SUCCESS") {
              void refresh().catch(error => console.warn("Could not refresh confirmed claim", error));
              resolve("success");
            } else {
              resolve("failed");
            }
          },
          onEmit: async status => {
            if (status === "SUCCESS") {
              void refresh().catch(error => console.warn("Could not refresh indexed claim", error));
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
      if (trackingStarted && !isCurrentWallet(store, account, walletClient)) {
        closePendingModal();
      } else if (!(error instanceof ClaimConfirmationPending) && canShowResult()) {
        if (error instanceof PortfolioClaimError && error.kind === "rejected") {
          feedback.broadcastRejected(getMessage(event, "error", messageData));
        } else if (error instanceof PortfolioClaimError && error.kind === "fee") {
          feedback.broadcastError({
            type: "CLAIM_FEE",
            title: "Modal:confirm.claimError.fee.title",
            description: "Modal:confirm.claimError.fee.desc",
          });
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
  }, [account, walletClient, currentChainId, rpcProvider, transactionService, eventStore, statusRepository, queryClient, store, beginBroadcast, closeModal, enqueue, dequeue, enqueueEvent, getMessage]);

  return { claim, isClaiming };
}
