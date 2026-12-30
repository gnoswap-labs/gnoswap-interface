import { useCallback } from "react";

import { WalletResponse } from "@common/clients/wallet-client/protocols";
import {
  BROADCAST_ERROR_VALUE,
  BroadcastErrorContent,
  outcomeUnknownError,
} from "@common/errors/broadcast/broadcast-error";
import { DexEventType } from "@repositories/common";
import { toTxOutcome } from "@utils/tx-outcome";
import { useMessage } from "./use-message";
import { SnackbarContent, useSnackbar } from "./use-snackbar";
import { useTransactionConfirmModal } from "./use-transaction-confirm-modal";
import { useTransactionEventStore } from "./use-transaction-event-store";

/**
 * PENDING
 * - Swap: Swapping n GNOT and n GNOT
 * - Add Liquidity: Adding n GNOT and n GNOT
 * - Remove Liquidity: Removing n GNOT and n GNOT
 * - Stake Position: Staking n GNOT and n GNOT
 * - Unstake Position: Unstaking n GNOT and n GNOT
 * - Incentivize: Adding n GNOT and n GNOT as incentives
 * - Claim: Claiming n GNOT and n GNOT
 * - Withdraw: Sending n GNOT
 *
 * SUCCESS
 * - Swap: Swapped n GNOT and n GNOT
 * - Add Liquidity: Added n GNOT and n GNOT
 * - Remove Liquidity: Removed n GNOT and n GNOT
 * - Stake Position: Staked n GNOT and n GNOT
 * - Unstake Position: Unstaked n GNOT and n GNOT
 * - Incentivize: Added n GNOT and n GNOT as incentives
 * - Claim: Claimed n GNOT and n GNOT
 * - Withdraw: Sent n GNOT
 *
 * FAIL
 * - Swap: Failed to swap n GNOT and n GNOT
 * - Add Liquidity: Failed to add n GNOT and n GNOT
 * - Remove Liquidity: Failed to remove n GNOT and n GNOT
 * - Stake Position: Failed to stake n GNOT and n GNOT
 * - Unstake Position: Failed to unstake n GNOT and n GNOT
 * - Incentivize: Failed to add n GNOT and n GNOT as incentives
 * - Claim: Failed to claim n GNOT and n GNOT
 * - Withdraw: Failed to Send n GNOT
 */

export const useBroadcastHandler = () => {
  const { clear } = useSnackbar();
  const { begin, closeModal } = useTransactionConfirmModal();
  const { getMessage } = useMessage();
  const { enqueueEvent } = useTransactionEventStore();

  const beginBroadcast = useCallback(() => {
    const { openModal, update: setTransactionModalData } = begin();
    const broadcastLoading = (content?: SnackbarContent) => {
      const modal = {
        status: "loading" as const,
        description: content?.description || "",
      };
      setTransactionModalData(modal);
      openModal();
      return modal;
    };

    const broadcastSuccess = (content: SnackbarContent, callback?: () => void) => {
      if (!content.txHash) {
        setTransactionModalData({
          status: "error",
          title: BROADCAST_ERROR_VALUE.DEFAULT.title,
          description: BROADCAST_ERROR_VALUE.DEFAULT.description,
        });
        openModal();
        return;
      }
      setTransactionModalData({
        status: "success",
        title: content.title || "",
        description: content.description || "",
        txHash: content.txHash,
        callback,
      });
      openModal();
    };

    const broadcastError = (errorContent: BroadcastErrorContent, callback?: () => void) => {
      setTransactionModalData({
        status: "error",
        title: errorContent.title || BROADCAST_ERROR_VALUE.DEFAULT.title,
        description: errorContent.description || BROADCAST_ERROR_VALUE.DEFAULT.description,
        callback,
        ...(errorContent.pendingBroadcastIds && { pendingBroadcastIds: errorContent.pendingBroadcastIds }),
      });
      openModal();
    };

    const broadcastRejected = (_content?: SnackbarContent, callback?: () => void) => {
      setTransactionModalData({
        status: "rejected",
        callback,
      });
      openModal();
    };

    return { broadcastLoading, broadcastSuccess, broadcastError, broadcastRejected };
  }, [begin]);

  const clearBroadcast = useCallback(() => {
    clear();
    closeModal();
  }, [clear, closeModal]);

  const processTx = async (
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
    emitCallback?: () => Promise<void>,
    onSuccess?: () => void,
  ) => {
    const { broadcastLoading, broadcastSuccess, broadcastRejected, broadcastError } = beginBroadcast();
    broadcastLoading(getMessage(eventType, "pending", messageData));

    let response = null;
    try {
      response = await func();
    } catch (error) {
      console.warn(`Something wrong in ${eventType}: ${error}`);
    }

    const outcome = toTxOutcome(response);
    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: eventType,
        checkWugnotTransfer: true,
        formatData: () => messageData,
        visibleEmitResult: true,
        onEmit: async () => {
          if (emitCallback) await emitCallback();
        },
      });
    }

    switch (outcome.kind) {
      case "success":
        broadcastSuccess(getMessage(eventType, "success", messageData, outcome.txHash));
        try {
          onSuccess?.();
        } catch (error) {
          // The tx already succeeded, so a cleanup failure must not change its result.
          console.warn(`onSuccess failed in ${eventType}: ${error}`);
        }
        break;
      case "rejected":
        broadcastRejected(getMessage(eventType, "error", messageData));
        break;
      case "unknown":
        broadcastError(outcomeUnknownError(outcome.pendingBroadcastId));
        break;
      case "failed":
      case "error": // Guard failures, unknown codes, or no response (including a thrown submission).
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        break;
    }
  };

  return { beginBroadcast, clearBroadcast, processTx };
};
