import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ERROR_VALUE } from "@common/errors/adena";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { QUERY_KEY } from "@query/query-keys";

interface ClaimVariables {
  poolPath: string;
  incentiveID: string;
  isRefunded: boolean;
}

export const useRemoveExternalIncentive = () => {
  const queryClient = useQueryClient();
  const { poolRepository } = useGnoswapContext();
  const { account } = useWallet();
  const { broadcastRejected, broadcastError, openModal } = useBroadcastHandler();

  const mutation = useMutation({
    mutationFn: ({ isRefunded, ...request }: ClaimVariables) =>
      isRefunded
        ? poolRepository.collectExternalIncentivePenalty(request)
        : poolRepository.removeExternalIncentive(request),
    onSuccess: ({ code }) => {
      if (code === 0) {
        return queryClient.invalidateQueries({ queryKey: [QUERY_KEY.poolStakingList, account?.address] });
      }
      if (code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
        broadcastRejected();
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      }
      openModal();
    },
    onError: () => {
      broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      openModal();
    },
  });

  const claim = (poolPath: string, incentiveID: string, isRefunded: boolean) => {
    if (account?.address) mutation.mutate({ poolPath, incentiveID, isRefunded });
  };

  return { claim, isClaiming: mutation.isLoading };
};
