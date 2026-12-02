import type { QueryClient } from "@tanstack/react-query";
import type { Atom } from "jotai";

import type { WalletClient } from "@common/clients/wallet-client";
import { AccountInfo, WalletResponse } from "@common/clients/wallet-client/protocols";
import { AdenaError, ERROR_VALUE } from "@common/errors/adena";
import { QUERY_KEY } from "@query/query-keys";
import { WalletState } from "@states/index";

export const isWalletLockedResponse = (response: Pick<WalletResponse, "code" | "type"> | null) => {
  return response?.code === ERROR_VALUE.WALLET_LOCKED.status && response.type === ERROR_VALUE.WALLET_LOCKED.type;
};

export const isWalletLockedError = (error: unknown) => {
  return error instanceof AdenaError && error.getType() === ERROR_VALUE.WALLET_LOCKED.type;
};

type WalletAccountIdentity = Pick<AccountInfo, "address" | "chainId">;

export function isCurrentWallet(
  store: { get: <Value>(atom: Atom<Value>) => Value },
  account: WalletAccountIdentity | null,
  client: WalletClient | null,
) {
  const current = store.get(WalletState.account);
  return (
    !!account?.address &&
    !!client &&
    current?.address === account.address &&
    current.chainId === account.chainId &&
    store.get(WalletState.client) === client
  );
}

// Detect balance cache updates that have not yet reached a render before signing.
export function getWalletBalanceQuerySnapshot(
  queryClient: QueryClient,
  account: WalletAccountIdentity | null,
  tokenAPath?: string,
  tokenBPath?: string,
) {
  const address = account?.address || "";
  const chainId = account?.chainId;
  return [
    queryClient.getQueryData([QUERY_KEY.accountGnotTokenBalance, chainId, address, "ugnot"]),
    queryClient.getQueryData([QUERY_KEY.tokenBalancesByAddress, address, chainId]),
    queryClient.getQueryData([QUERY_KEY.swapExtensionBalance, tokenAPath, address, chainId]),
    queryClient.getQueryData([QUERY_KEY.swapExtensionBalance, tokenBPath, address, chainId]),
  ];
}

/**
 * Returns true when the wallet reports a different address or chain than the one the app holds.
 * Failed responses (e.g. a locked wallet) are not treated as a change.
 */
export const hasWalletAccountChanged = (
  account: WalletAccountIdentity | null,
  response: Pick<WalletResponse<WalletAccountIdentity>, "status" | "data"> | null,
) => {
  if (!account || response?.status !== "success" || !response.data) {
    return false;
  }
  return response.data.address !== account.address || response.data.chainId !== account.chainId;
};
