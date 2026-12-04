import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import React from "react";

import type { WalletClient } from "@common/clients/wallet-client";
import { GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import { AccountModel } from "@models/account/account-model";
import { CommonState, WalletState } from "@states/index";
import { IncreasePositionModal, useIncreasePositionModal } from "./use-increase-position-modal";

const wallet = {
  account: { address: "g1first", chainId: "chain-a" },
  currentChainId: "chain-a",
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "SOCIAL_WALLET" } as WalletClient,
};
let balances: Record<string, string | null> = {};
const increaseLiquidity = jest.fn();

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ tokens: [GNOT_TOKEN, GNS_TOKEN], isFetched: true, updateBalances: jest.fn(), displayBalanceStringMap: balances }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { increaseLiquidity } }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ broadcastLoading: jest.fn(), broadcastRejected: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({ invalidateQueryKey: jest.fn() }) }));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ back: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({ useTransactionConfirmModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer", () => ({
  __esModule: true,
  default: ({ confirm }: { confirm: () => void }) => <button onClick={confirm}>Confirm increase</button>,
}));

const props = {
  selectedPosition: { id: 1, poolPath: "pool", pool: { tokenA: GNOT_TOKEN, tokenB: GNS_TOKEN } },
  tokenA: GNOT_TOKEN,
  tokenB: GNS_TOKEN,
  tokenAAmountInput: { token: GNOT_TOKEN, amount: "2", usdValue: "-" },
  tokenBAmountInput: { token: GNS_TOKEN, amount: "3", usdValue: "-" },
  slippage: 0.5,
  swapFeeTier: "FEE_3000",
  minPriceStr: "0",
  maxPriceStr: "∞",
  isDepositTokenA: true,
  isDepositTokenB: true,
} as unknown as IncreasePositionModal;

describe("increase position confirmation wallet identity", () => {
  it.each(["account", "chain"])("rejects stale confirmation across a %s change and accepts a new one", identity => {
    wallet.account = { address: "g1first", chainId: "chain-a" };
    wallet.currentChainId = "chain-a";
    balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
    increaseLiquidity.mockReset().mockResolvedValue(null);
    const store = createStore();
    store.set(WalletState.account, wallet.account as AccountModel);
    store.set(WalletState.client, wallet.walletClient);
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}><Provider store={store}>{children}</Provider></QueryClientProvider>
    );
    const hook = renderHook(() => useIncreasePositionModal(props), { wrapper });
    act(() => hook.result.current.openModal());
    const rendered = render(<Provider store={store}>{store.get(CommonState.modalContent)}</Provider>);

    balances = { [GNOT_TOKEN.priceID]: null, [GNS_TOKEN.priceID]: null };
    hook.rerender();
    fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
    expect(increaseLiquidity).not.toHaveBeenCalled();

    wallet.account = identity === "account"
      ? { address: "g1second", chainId: "chain-a" }
      : { address: "g1first", chainId: "chain-b" };
    wallet.currentChainId = wallet.account.chainId;
    act(() => store.set(WalletState.account, wallet.account as AccountModel));
    fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
    expect(increaseLiquidity).not.toHaveBeenCalled();
    balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
    hook.rerender();
    fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
    expect(increaseLiquidity).not.toHaveBeenCalled();

    act(() => hook.result.current.openModal());
    rendered.unmount();
    render(<Provider store={store}>{store.get(CommonState.modalContent)}</Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
    expect(increaseLiquidity).toHaveBeenCalledTimes(1);
  });
});
