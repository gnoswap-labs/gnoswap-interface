import React from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { CommonState } from "@states/index";
import { TransactionModal } from "@states/common";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useBroadcastHandler } from "./use-broadcast-handler";

jest.mock("@containers/transaction-approval-modal-container/TransactionApprovalModalContainer", () => () => null);

jest.mock("./use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("./use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("./use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ account: null }) }));
jest.mock("./use-gnoscan-url", () => ({
  useGnoscanUrl: () => ({ getTxUrl: (hash: string) => `https://scanner.test/tx/${hash}` }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));

const router = { pathname: "/swap" };
jest.mock("./use-custom-router", () => ({ __esModule: true, default: () => router }));

function setup() {
  router.pathname = "/swap";
  window.history.replaceState(null, "", router.pathname);
  const store = createStore();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Provider store={store}>
      <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
    </Provider>
  );
  const host = render(<ModalContainer />, { wrapper });
  return { store, host, ...renderHook(() => useBroadcastHandler(), { wrapper }) };
}

it("preserves loading text and the successful transaction link and close callback", () => {
  const { result, store } = setup();
  const callback = jest.fn();

  act(() => result.current.broadcastLoading({ description: "Swapping <b>1 GNOT</b>" }));
  expect(screen.getByText("1 GNOT")).toBeInTheDocument();
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);

  act(() => result.current.broadcastSuccess({ title: "Swap", description: "Swapped", txHash: "abc123" }, callback));
  expect(store.get(CommonState.transactionModalData)).toEqual({
    status: "success",
    title: "Swap",
    description: "Swapped",
    txHash: "abc123",
    callback,
  });
  const txLink = screen.getByRole("link", { name: /Modal:confirm.general.submitted.viewTx/ });
  expect(txLink).toHaveAttribute("href", "https://scanner.test/tx/abc123");
  expect(txLink).toHaveAttribute("target", "_blank");
  expect(callback).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(callback).toHaveBeenCalledTimes(1);
  expect(store.get(CommonState.transactionModalData)).toBeNull();
  expect(store.get(CommonState.openedTransactionModal)).toBe(false);
});

it.each([undefined, ""])("does not create a success state with missing hash %s", txHash => {
  const { result, store } = setup();
  const callback = jest.fn();
  act(() => result.current.openModal());
  act(() => result.current.broadcastSuccess({ txHash }, callback));
  expect(store.get(CommonState.transactionModalData)).toMatchObject({
    status: "error",
    title: BROADCAST_ERROR_VALUE.DEFAULT.title,
    description: BROADCAST_ERROR_VALUE.DEFAULT.description,
  });
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(callback).not.toHaveBeenCalled();
});

it("replaces success data with error and rejected states and preserves callbacks", () => {
  const { result, store } = setup();
  const callback = jest.fn();
  act(() => result.current.openModal());
  act(() => result.current.broadcastSuccess({ txHash: "abc123" }));
  act(() => result.current.broadcastError({ type: "DEFAULT", title: "" }));
  expect(store.get(CommonState.transactionModalData)).toEqual({
    status: "error",
    title: BROADCAST_ERROR_VALUE.DEFAULT.title,
    description: BROADCAST_ERROR_VALUE.DEFAULT.description,
  });
  expect(screen.getByText(BROADCAST_ERROR_VALUE.DEFAULT.description)).toBeInTheDocument();

  act(() => result.current.broadcastRejected(undefined, callback));
  expect(store.get(CommonState.transactionModalData)).toEqual({ status: "rejected", callback });
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(callback).toHaveBeenCalledTimes(1);
});

it("renders a result delivered after the broadcast caller unmounts", () => {
  const { result, unmount } = setup();
  const { broadcastRejected, openModal } = result.current;
  unmount();
  act(() => {
    broadcastRejected();
    openModal();
  });
  expect(screen.getByText("Modal:confirm.general.rejected.title")).toBeVisible();
});

it("discards the result and callback on a route change", () => {
  const { host, result, store } = setup();
  const callback = jest.fn();
  act(() => {
    result.current.broadcastRejected(undefined, callback);
    result.current.openModal();
  });
  expect(screen.getByText("Modal:confirm.general.rejected.title")).toBeVisible();

  router.pathname = "/earn";
  host.rerender(<ModalContainer />);
  expect(store.get(CommonState.openedTransactionModal)).toBe(false);
  expect(store.get(CommonState.transactionModalData)).toBeNull();
  act(() => result.current.openModal());
  expect(screen.queryByText("Modal:confirm.general.rejected.title")).not.toBeInTheDocument();
  expect(callback).not.toHaveBeenCalled();
});

it("ignores a result delivered after leaving the caller's page", () => {
  const { host, result, store, unmount } = setup();
  const { broadcastLoading, broadcastSuccess, openModal } = result.current;
  const callback = jest.fn();
  act(() => broadcastLoading({ description: "Waiting for wallet" }));
  expect(screen.getByText("Waiting for wallet")).toBeVisible();

  unmount();
  router.pathname = "/earn";
  window.history.replaceState(null, "", router.pathname);
  host.rerender(<ModalContainer />);
  act(() => {
    openModal();
    broadcastSuccess({ txHash: "abc123" }, callback);
  });

  expect(screen.queryByRole("button", { name: "common:action.close" })).not.toBeInTheDocument();
  expect(store.get(CommonState.openedTransactionModal)).toBe(false);
  expect(store.get(CommonState.transactionModalData)).toBeNull();
  expect(callback).not.toHaveBeenCalled();
});

it("rejects invalid state combinations at compile time", () => {
  // @ts-expect-error Success requires a transaction hash.
  const missingHash: TransactionModal = { status: "success", title: "Swap", description: "Swapped" };
  // @ts-expect-error Success cannot contain a null transaction hash.
  const nullHash: TransactionModal = { status: "success", title: "Swap", description: "Swapped", txHash: null };
  // @ts-expect-error Rejected states have no transaction hash.
  const rejectedHash: TransactionModal = { status: "rejected", txHash: "abc123" };
  // @ts-expect-error Error states require a description.
  const missingDescription: TransactionModal = { status: "error", title: "Failed" };
  expect([missingHash, nullHash, rejectedHash, missingDescription]).toHaveLength(4);
});
