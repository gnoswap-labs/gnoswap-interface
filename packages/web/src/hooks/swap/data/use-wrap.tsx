import type { ContractOptions } from "@common/clients/wallet-client/adena/adena";
import { GNOT_TOKEN } from "@common/values/token-constant";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useStore } from "jotai";
import BigNumber from "bignumber.js";
import { useCallback, useRef } from "react";

export const useWrap = () => {
  const { currentChainId, swapRouterRepository, tokenRepository } = useGnoswapContext();
  const { account, walletClient } = useWallet();
  const store = useStore();
  const currentAddressRef = useRef(account?.address);
  currentAddressRef.current = account?.address;

  const sendUnwrap = useCallback(
    async (tokenAmount: string, options: ContractOptions) => {
      const rawTokenAmount = BigNumber(tokenAmount);
      if (!rawTokenAmount.isFinite() || rawTokenAmount.isLessThan(1000)) {
        return null;
      }

      const displayTokenAmount = rawTokenAmount.shiftedBy(-GNOT_TOKEN.decimals).toFixed();

      return swapRouterRepository.sendUnwrapToken({
        token: GNOT_TOKEN,
        tokenAmount: displayTokenAmount,
        ...options,
      });
    },
    [swapRouterRepository],
  );
  const unwrap = useCallback((tokenAmount: string) => sendUnwrap(tokenAmount, {}), [sendUnwrap]);

  const unwrapAll = useCallback(
    async (txHash: string) => {
      const address = account?.address;
      const chainId = account?.chainId;
      if (!txHash || !address || !chainId || chainId !== currentChainId ||
          currentAddressRef.current !== address || !isCurrentWallet(store, account, walletClient)) return null;

      const balances = await tokenRepository.getGrc20BalanceReceiptByAddress(address, txHash);
      if (currentAddressRef.current !== address || !isCurrentWallet(store, account, walletClient) ||
          balances.accountBalanceApplied !== true) return null;

      const wugnotBalance = balances.data.find(balance => balance.path === WRAPPED_GNOT_PATH);
      if (!wugnotBalance) return null;
      // Notifications outlive this hook; verify the actual wallet and chain after the receipt request.
      const signer = await walletClient?.getAccount();
      if (signer?.status !== "success" || signer.data?.address !== address || signer.data.chainId !== chainId ||
          currentAddressRef.current !== address || !isCurrentWallet(store, account, walletClient)) return null;
      return sendUnwrap(wugnotBalance.amount, { withNotification: true, isVisibleResult: true });
    },
    [account, currentChainId, store, tokenRepository, sendUnwrap, walletClient],
  );

  return {
    unwrap,
    unwrapAll,
  };
};
