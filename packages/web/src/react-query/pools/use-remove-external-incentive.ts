import { useCallback } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";

export const useRemoveExternalIncentive = () => {
  const { poolRepository } = useGnoswapContext();
  const { account } = useWallet();
  const { broadcastRejected, broadcastError } = useBroadcastHandler();
  const { openModal } = useTransactionConfirmModal();

  return useCallback(
    async (poolPath: string, incentiveID: string, isRefunded: boolean) => {
      if (!account?.address) return;

      try {
        const request = { poolPath, incentiveID };
        const response = isRefunded
          ? await poolRepository.collectExternalIncentivePenalty(request)
          : await poolRepository.removeExternalIncentive(request);
        if (response.code === 0) return;

        if (response.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
          broadcastRejected();
        } else {
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        }
      } catch {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      }
      openModal();
    },
    [account?.address, poolRepository, broadcastRejected, broadcastError, openModal],
  );
};
