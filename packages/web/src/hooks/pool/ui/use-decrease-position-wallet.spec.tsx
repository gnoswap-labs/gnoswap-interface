import { act, render, renderHook } from "@testing-library/react";
import { createStore, useAtomValue } from "jotai";
import React from "react";

import type { WalletType } from "@app-types/wallet.types";
import type { WalletClient } from "@common/clients/wallet-client";
import { GNS_TOKEN, GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { closeResult, closeResultAndExpectToStay, getMessage, Providers, resetTxFlowMocks } from "@test/tx-flow";
import type { AccountModel } from "@models/account/account-model";
import { CommonState, WalletState } from "@states/index";

import { DecreasePositionModal, useDecreasePositionModal } from "./use-decrease-position-modal";

const mockDecreaseLiquidity = jest.fn();
const back = jest.fn();
beforeEach(() => {
  resetTxFlowMocks();
  mockDecreaseLiquidity.mockReset().mockResolvedValue(null);
  back.mockReset();
});

jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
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
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ back }) }));
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock(
  "@layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer",
  () => ({
    __esModule: true,
    default: () => <button>Confirm decrease</button>,
  }),
);

function setup(walletType: WalletType = "SOCIAL_WALLET") {
  const store = createStore();
  store.set(WalletState.account, { address: "g1first", chainId: "dev" } as AccountModel);
  store.set(WalletState.client, { getWalletType: () => walletType } as WalletClient);
  const props = {
    positionId: "1",
    tokenA: GNOT_TOKEN,
    tokenB: GNS_TOKEN,
    slippage: 1,
    swapFeeTier: "FEE_3000",
    calculatedLiquidity: "2",
  } as DecreasePositionModal;
  const wrapper = ({ children }: React.PropsWithChildren) => <Providers store={store}>{children}</Providers>;
  const { result } = renderHook(() => useDecreasePositionModal(props), { wrapper });
  render(<ModalContainer />, { wrapper });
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
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<boolean> }>;

  await act(async () => {
    const confirmation = form.props.confirm();
    expect(store.get(CommonState.openedTransactionModal)).toBe(false);
    await confirmation;
  });

  expect(store.get(CommonState.transactionModalData)?.status).toBe("rejected");
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
  closeResultAndExpectToStay("Confirm decrease", true, back);
  expect(store.get(CommonState.openedModal)).toBe(true);
  expect(store.get(CommonState.modalContent)).toBe(form);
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
  closeResultAndExpectToStay("Confirm decrease", true, back);
  expect(store.get(CommonState.openedModal)).toBe(true);
  expect(store.get(CommonState.modalContent)).toBe(form);
});

it("uses received symbols and zero amounts for pending and success, then goes back on close", async () => {
  mockDecreaseLiquidity.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  const { store, result } = setup("ADENA");
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<boolean> }>;
  await act(async () => {
    await form.props.confirm();
  });
  const message = {
    tokenASymbol: WUGNOT_TOKEN.symbol,
    tokenBSymbol: GNS_TOKEN.symbol,
    tokenAAmount: "0",
    tokenBAmount: "0",
  };
  expect(getMessage).toHaveBeenCalledWith("REMOVE", "pending", message);
  expect(getMessage).toHaveBeenCalledWith("REMOVE", "success", message, "hash");
  expect(store.get(CommonState.transactionModalData)?.status).toBe("success");
  expect(back).not.toHaveBeenCalled();
  closeResult();
  expect(back).toHaveBeenCalledTimes(1);
});
