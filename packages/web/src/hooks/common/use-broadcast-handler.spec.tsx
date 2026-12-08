import React from "react";
import Router from "next/router";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DexEvent } from "@repositories/common";
import { CommonState } from "@states/index";
import { TransactionModal } from "@states/common";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useBroadcastHandler } from "./use-broadcast-handler";

jest.mock("@containers/transaction-approval-modal-container/TransactionApprovalModalContainer", () => () => null);

jest.mock("./use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("./use-message", () => ({
  useMessage: () => ({
    getMessage: (_event: unknown, _status: unknown, _data: unknown, txHash?: string) => ({ txHash }),
  }),
}));
jest.mock("./use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("./use-gnoscan-url", () => ({
  useGnoscanUrl: () => ({ getTxUrl: (hash: string) => `https://scanner.test/tx/${hash}` }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));

function navigate(url: string) {
  act(() => {
    window.history.replaceState(null, "", url);
    Router.events.emit("routeChangeComplete", url, { shallow: true });
  });
}

function setup(path = "/swap") {
  window.history.replaceState(null, "", path);
  const store = createStore();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Provider store={store}>
      <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
    </Provider>
  );
  render(<ModalContainer />, { wrapper });
  return { store, ...renderHook(() => useBroadcastHandler(), { wrapper }) };
}

it("opens the default error result modal when processTx submission throws", async () => {
  const { result, store } = setup();

  await act(async () => {
    await result.current.processTx(
      async () => {
        throw new Error("Wallet initialization failed");
      },
      DexEvent.DELEGATE,
      {},
    );
  });

  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
  expect(store.get(CommonState.transactionModalData)).toMatchObject({
    status: "error",
    title: BROADCAST_ERROR_VALUE.DEFAULT.title,
    description: BROADCAST_ERROR_VALUE.DEFAULT.description,
  });
});

it("keeps the success result modal and resolves when onSuccess throws", async () => {
  const { result, store } = setup();
  const error = new Error("Success callback failed");
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

  await act(async () => {
    const submission = result.current.processTx(
      async () => ({ code: 0, status: "success", type: "", message: "", data: { hash: "abc123" } }),
      DexEvent.DELEGATE,
      {},
      undefined,
      () => {
        throw error;
      },
    );
    await expect(submission).resolves.toBeUndefined();
  });

  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
  expect(store.get(CommonState.transactionModalData)).toMatchObject({ status: "success", txHash: "abc123" });
  warn.mockRestore();
});

it.each(["success", "error", "rejected"] as const)("opens the result modal for %s without a loading modal", status => {
  const { result, store } = setup();
  const submission = result.current.beginBroadcast();
  const show = {
    success: () => submission.broadcastSuccess({ txHash: "abc123" }),
    error: () => submission.broadcastError(BROADCAST_ERROR_VALUE.DEFAULT),
    rejected: () => submission.broadcastRejected(),
  };

  act(show[status]);
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
  expect(store.get(CommonState.transactionModalData)?.status).toBe(status);
});

it("preserves loading text and the successful transaction link and close callback", () => {
  const { result, store } = setup();
  const submission = result.current.beginBroadcast();
  const callback = jest.fn();

  let loadingModal: ReturnType<typeof submission.broadcastLoading> | undefined;
  act(() => {
    loadingModal = submission.broadcastLoading({ description: "Swapping <b>1 GNOT</b>" });
  });
  expect(screen.getByText("1 GNOT")).toBeInTheDocument();
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
  expect(store.get(CommonState.transactionModalData)).toBe(loadingModal);

  act(() => submission.broadcastSuccess({ title: "Swap", description: "Swapped", txHash: "abc123" }, callback));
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

it("opens the default error modal for a missing hash", () => {
  const { result, store } = setup();
  const submission = result.current.beginBroadcast();
  const callback = jest.fn();
  act(() => submission.broadcastSuccess({ txHash: undefined }, callback));
  expect(store.get(CommonState.openedTransactionModal)).toBe(true);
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
  const submission = result.current.beginBroadcast();
  const callback = jest.fn();
  act(() => submission.broadcastSuccess({ txHash: "abc123" }));
  act(() => submission.broadcastError({ type: "DEFAULT", title: "" }));
  expect(store.get(CommonState.transactionModalData)).toEqual({
    status: "error",
    title: BROADCAST_ERROR_VALUE.DEFAULT.title,
    description: BROADCAST_ERROR_VALUE.DEFAULT.description,
  });
  expect(screen.getByText(BROADCAST_ERROR_VALUE.DEFAULT.description)).toBeInTheDocument();

  act(() => submission.broadcastRejected(undefined, callback));
  expect(store.get(CommonState.transactionModalData)).toEqual({ status: "rejected", callback });
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(callback).toHaveBeenCalledTimes(1);
});

it("discards the result and callback on a route change", () => {
  const { result } = setup();
  const submission = result.current.beginBroadcast();
  const callback = jest.fn();
  act(() => submission.broadcastRejected(undefined, callback));
  expect(screen.getByText("Modal:confirm.general.rejected.title")).toBeVisible();

  navigate("/earn");
  act(() => submission.broadcastRejected(undefined, callback));
  expect(screen.queryByText("Modal:confirm.general.rejected.title")).not.toBeInTheDocument();
  expect(callback).not.toHaveBeenCalled();
});

it("ignores a result delivered after leaving the caller's page", () => {
  const { result, unmount } = setup();
  const { broadcastLoading, broadcastSuccess } = result.current.beginBroadcast();
  const callback = jest.fn();
  act(() => broadcastLoading({ description: "Waiting for wallet" }));
  expect(screen.getByText("Waiting for wallet")).toBeVisible();

  unmount();
  navigate("/earn");
  act(() => broadcastSuccess({ txHash: "abc123" }, callback));

  expect(screen.queryByRole("button", { name: "common:action.close" })).not.toBeInTheDocument();
  expect(callback).not.toHaveBeenCalled();
});

it.each<[string, string, string[]]>([
  ["returning to the submission route", "/swap", ["/earn", "/swap"]],
  ["changing only the pool query", "/earn/pool/stake?pool=A", ["/earn/pool/stake?pool=B"]],
])("ignores a late result after %s", (_label, start, urls) => {
  const { result, store } = setup(start);
  const { broadcastLoading, broadcastSuccess } = result.current.beginBroadcast();
  const callback = jest.fn();
  act(() => broadcastLoading());
  urls.forEach(navigate);
  act(() => broadcastSuccess({ txHash: "old" }, callback));
  const close = screen.queryByRole("button", { name: "common:action.close" });
  if (close) fireEvent.click(close);
  expect(callback).not.toHaveBeenCalled();
  expect(close).toBeNull();
  expect(store.get(CommonState.openedTransactionModal)).toBe(false);
  expect(store.get(CommonState.transactionModalData)).toBeNull();
});

it("uses the visit at submission when the form stays mounted across navigation", () => {
  const { result } = setup();
  const { beginBroadcast } = result.current;
  const first = beginBroadcast();
  navigate("/earn");
  const second = beginBroadcast();
  act(() => {
    second.broadcastLoading({ description: "Current submission" });
    first.broadcastRejected();
  });
  expect(screen.getByText("Current submission")).toBeVisible();
});

it("shows a same-visit rejection after the submitting form unmounts", () => {
  const { result, unmount } = setup();
  const { broadcastRejected } = result.current.beginBroadcast();
  unmount();
  act(() => broadcastRejected());
  expect(screen.getByText("Modal:confirm.general.rejected.title")).toBeVisible();
});

it("keeps the result after a hash-only change", () => {
  const { result } = setup("/governance#5");
  const { broadcastRejected } = result.current.beginBroadcast();
  act(() => {
    window.history.replaceState(null, "", "/governance");
    Router.events.emit("hashChangeComplete", "/governance", { shallow: true });
  });
  act(() => broadcastRejected());
  expect(screen.getByText("Modal:confirm.general.rejected.title")).toBeVisible();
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
