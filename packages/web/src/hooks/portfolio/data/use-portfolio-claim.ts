import { useAtomValue, useStore } from "jotai";
import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { WalletClient } from "@common/clients/wallet-client";
import { AccountInfo } from "@common/clients/wallet-client/protocols";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { PortfolioClaimError, preparePortfolioClaim } from "@services/portfolio-claim/portfolio-claim";
import { WalletState } from "@states/index";
import { showTransactionApprovalModal, withGasFee } from "@utils/transaction-utils";

export function usePortfolioClaim() {
  const account = useAtomValue(WalletState.account);
  const walletClient = useAtomValue(WalletState.client);
  const store = useStore();
  const { currentChainId, rpcProvider, transactionService, eventStore } = useGnoswapContext();
  const queryClient = useQueryClient();
  const { beginBroadcast } = useBroadcastHandler();
  const { getMessage } = useMessage();
  const [isClaiming, setIsClaiming] = useState(false);
  const busy = useRef(false);

  const claim = useCallback(async (targets: PortfolioRewardClaimTarget[], options?: { usdValue?: string | null }) => {
    if (busy.current) throw new PortfolioClaimError("wallet", "A claim is already in progress");
    busy.current = true;
    setIsClaiming(true);
    const feedback = beginBroadcast();
    const messageData = { tokenAAmount: options?.usdValue == null ? "—" : `$${options.usdValue}` };
    const event = DexEvent.CLAIM_FEE;

    try {
      if (!account || !walletClient || !rpcProvider || account.chainId !== currentChainId) {
        throw new PortfolioClaimError("wallet", "Connect a wallet on the active chain to claim rewards");
      }
      const currentAccount = async (wallet: WalletClient): Promise<AccountInfo> => {
        if (!isCurrentWallet(store, account, wallet)) {
          throw new PortfolioClaimError("wallet", "The connected wallet or network changed");
        }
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
      await currentAccount(walletClient);

      if (walletClient.getWalletType() === "SOCIAL_WALLET") {
        // The approval modal allows editing the memo. If it changes, remeasure
        // that exact transaction and ask again if its displayed fee changed.
        while (preflight.status === "ready") {
          const prepared = preflight.claim;
          const approved = await showTransactionApprovalModal(withGasFee(prepared.document, prepared.gasWanted, prepared.gasFee));
          if (!approved) throw new PortfolioClaimError("rejected", "Transaction rejected");
          await currentAccount(walletClient);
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
        feedback.broadcastLoading(getMessage(event, "pending", messageData));
        await walletClient.addEstablishedSite("Gnoswap");
      }

      await currentAccount(walletClient);
      const prepared = preflight.claim;
      const response = await walletClient.sendTransaction({
        messages: prepared.messages,
        gasWanted: prepared.gasWanted,
        gasFee: prepared.gasFee,
        memo: prepared.document.memo,
      });
      if (response.code === 4000 || response.type === "TRANSACTION_REJECTED") {
        throw new PortfolioClaimError("rejected", response.message || "Transaction rejected");
      }
      if (response.code !== 0 || response.status !== "success" || !response.data?.hash) {
        const kind = /insufficient(?:\s|\w)*(?:funds|coins|balance)/i.test(response.message) ? "insufficient" : "wallet";
        throw new PortfolioClaimError(kind, response.message || "Transaction was not accepted");
      }

      const txHash = response.data.hash;
      feedback.broadcastLoading(getMessage(event, "pending", messageData));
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
      const confirmation = new Promise<void>((resolve, reject) => {
        eventStore.addEvent(
          txHash,
          async result => {
            if (result.status === "SUCCESS") {
              void refresh().catch(error => console.warn("Could not refresh confirmed claim", error));
              resolve();
            } else if (result.status === "FAILED") {
              reject(new PortfolioClaimError("confirmation", "The claim failed on chain"));
            }
          },
          async result => {
            if (result.status === "SUCCESS") await refresh();
          },
        );
      });
      // Switching networks replaces the shared event store, even if the user
      // later switches back. Keep polling the captured store until confirmation.
      let receiptTimer: number | undefined;
      const updateReceiptPolling = () => {
        if (store.get(WalletState.account)?.chainId !== currentChainId) {
          receiptTimer ??= window.setInterval(() => {
            void eventStore.updatePendingEvents();
          }, 1000);
        }
      };
      const unsubscribe = store.sub(WalletState.account, updateReceiptPolling);
      updateReceiptPolling();
      try {
        await confirmation;
      } finally {
        unsubscribe();
        if (receiptTimer !== undefined) window.clearInterval(receiptTimer);
      }
      feedback.broadcastSuccess(getMessage(event, "success", messageData, txHash));
      return { status: "success" as const };
    } catch (error) {
      if (error instanceof PortfolioClaimError && error.kind === "rejected") {
        feedback.broadcastRejected(getMessage(event, "error", messageData));
      } else if (error instanceof PortfolioClaimError && error.kind === "insufficient") {
        feedback.broadcastError({ ...BROADCAST_ERROR_VALUE.DEFAULT, title: "common:btn.insuffiBal" });
      } else {
        feedback.broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      }
      throw error;
    } finally {
      busy.current = false;
      setIsClaiming(false);
    }
  }, [account, walletClient, currentChainId, rpcProvider, transactionService, eventStore, queryClient, store, beginBroadcast, getMessage]);

  return { claim, isClaiming };
}
