import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider, useAtomValue } from "jotai";
import React from "react";

import type { WalletClient } from "@common/clients/wallet-client";
import { GNS_TOKEN, GNOT_TOKEN } from "@common/values/token-constant";
import type { AccountModel } from "@models/account/account-model";
import { CommonState, WalletState } from "@states/index";

import { DecreasePositionModal, useDecreasePositionModal } from "./use-decrease-position-modal";

const mockDecreaseLiquidity = jest.fn().mockResolvedValue(null);

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    account: useAtomValue(WalletState.account),
    walletClient: useAtomValue(WalletState.client),
    currentChainId: "dev",
    availNetwork: true,
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateBalances: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { decreaseLiquidity: mockDecreaseLiquidity } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ back: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({}) }));
jest.mock("@layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer", () => ({
  __esModule: true,
  default: () => null,
}));

function setup() {
  const store = createStore();
  store.set(WalletState.account, { address: "g1first", chainId: "dev" } as AccountModel);
  store.set(WalletState.client, { getWalletType: () => "SOCIAL_WALLET" } as WalletClient);
  const props = {
    positionId: "1",
    tokenA: GNOT_TOKEN,
    tokenB: GNS_TOKEN,
    slippage: 1,
    swapFeeTier: "FEE_3000",
    calculatedLiquidity: "2",
  } as DecreasePositionModal;
  const queryClient = new QueryClient();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={queryClient}><Provider store={store}>{children}</Provider></QueryClientProvider>
  );
  const { result } = renderHook(() => useDecreasePositionModal(props), { wrapper });
  return { store, result };
}

it("rejects a decrease confirmation after an account switch and submits a reopened one with the current caller", async () => {
  const { store, result } = setup();
  act(() => result.current.openModal());
  const oldModal = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<boolean> }>;

  act(() => store.set(WalletState.account, { address: "g1second", chainId: "dev" } as AccountModel));
  await act(async () => { await oldModal.props.confirm(); });
  expect(mockDecreaseLiquidity).not.toHaveBeenCalled();

  act(() => result.current.openModal());
  const newModal = store.get(CommonState.modalContent) as typeof oldModal;
  await act(async () => { await newModal.props.confirm(); });
  expect(mockDecreaseLiquidity).toHaveBeenCalledWith(expect.objectContaining({ caller: "g1second" }));
});

it("opens the rejected result modal when a social wallet declines a decrease", async () => {
  const { store, result } = setup();
  mockDecreaseLiquidity.mockResolvedValueOnce({ code: 4000 });
  act(() => result.current.openModal());
  const modal = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<boolean> }>;

  await act(async () => {
    const confirmation = modal.props.confirm();
    expect(store.get(CommonState.openedTransactionModal)).toBe(false);
    await confirmation;
  });

  expect(store.get(CommonState.transactionModalData)?.status).toBe("rejected");
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
});

it.each(["null", "throw"])("opens an error result when decrease liquidity returns %s", async response => {
  if (response === "throw") mockDecreaseLiquidity.mockRejectedValueOnce(new Error("Wallet unavailable"));
  const { store, result } = setup();
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<boolean> }>;
  await act(async () => {
    await form.props.confirm();
  });
  expect(store.get(CommonState.transactionModalData)?.status).toBe("error");
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
});
