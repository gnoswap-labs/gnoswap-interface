import { act, render, renderHook, screen } from "@testing-library/react";
import { createStore } from "jotai";
import type { PropsWithChildren } from "react";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { DexEvent } from "@repositories/common";
import { CommonState } from "@states/index";
import { closeResult, getWalletType, Providers } from "@test/tx-flow";
import { useTxOutcomeFeedback } from "./use-tx-outcome-feedback";

jest.mock("@hooks/wallet/data/use-wallet", () => jest.requireActual("@test/tx-flow").walletMock());
jest.mock("./use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("./use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("./use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("./use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);

function setup(onFailureClose?: (() => void) | null) {
  const store = createStore();
  store.set(CommonState.openedModal, true);
  store.set(CommonState.modalContent, <button>Confirm</button>);
  const wrapper = ({ children }: PropsWithChildren) => <Providers store={store}>{children}</Providers>;
  const onSuccessClose = jest.fn();
  render(<ModalContainer />, { wrapper });
  const { result } = renderHook(() => useTxOutcomeFeedback({ event: DexEvent.ADD, onSuccessClose, onFailureClose }), {
    wrapper,
  });
  return { ...result.current(), store, onSuccessClose };
}

it("shows success immediately and runs the success callback only on close", () => {
  const { show, store, onSuccessClose } = setup();
  act(() => show({ kind: "success", txHash: "hash" }));
  expect(store.get(CommonState.transactionModalData)).toMatchObject({ status: "success", txHash: "hash" });
  expect(onSuccessClose).not.toHaveBeenCalled();
  closeResult();
  expect(onSuccessClose).toHaveBeenCalledTimes(1);
});

it("shows the default error and drops the success callback when the hash is missing", () => {
  const { show, store, onSuccessClose } = setup();
  act(() => show({ kind: "success" }));
  expect(store.get(CommonState.transactionModalData)).toMatchObject({
    status: "error",
    description: BROADCAST_ERROR_VALUE.DEFAULT.description,
  });
  closeResult();
  expect(onSuccessClose).not.toHaveBeenCalled();
});

describe.each(["rejected", "failed", "error"] as const)("%s result", kind => {
  it("clears the form on close by default", () => {
    const { show, store } = setup();
    act(() => show({ kind }));
    expect(store.get(CommonState.transactionModalData)?.status).toBe(kind === "rejected" ? "rejected" : "error");
    closeResult();
    expect(store.get(CommonState.openedModal)).toBe(false);
  });

  it("keeps the form and omits the close callback when configured with null", () => {
    const { show, store } = setup(null);
    act(() => show({ kind }));
    expect(store.get(CommonState.transactionModalData)?.callback).toBeUndefined();
    closeResult();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeVisible();
  });
});

it.each([
  ["ADENA", true],
  ["SOCIAL_WALLET", false],
] as const)("gates pending feedback for %s", (wallet, opens) => {
  getWalletType.mockReturnValue(wallet);
  const { showPending, store } = setup();
  act(() => showPending({}));
  expect(store.get(CommonState.openedTransactionModal)).toBe(opens);
  expect(store.get(CommonState.transactionModalData)?.status).toBe(opens ? "loading" : undefined);
});
