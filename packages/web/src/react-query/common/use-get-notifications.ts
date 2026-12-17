import { UseQueryOptions, useQuery } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";

import { QUERY_KEY } from "../query-keys";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TransactionGroupsType } from "@models/notification";

const REFETCH_INTERVAL = 5_000;

export const notificationsQueryKey = (chainId: string | undefined, address: string | undefined) =>
  [QUERY_KEY.notifications, chainId, address] as const;

export const useGetNotifications = (options?: UseQueryOptions<TransactionGroupsType[], Error>) => {
  const { notificationRepository } = useGnoswapContext();
  const { account, availNetwork, currentChainId } = useWallet();

  return useQuery<TransactionGroupsType[], Error>({
    queryKey: notificationsQueryKey(currentChainId, account?.address),
    queryFn: () => {
      if (!account?.address) {
        return [];
      }
      return notificationRepository.getGroupedNotification({
        address: account.address,
      });
    },
    refetchInterval: REFETCH_INTERVAL,
    enabled: !!account?.address && availNetwork,
    ...options,
  });
};
