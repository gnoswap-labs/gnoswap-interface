import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import Router from "next/router";
import React from "react";

import { AdenaMobile, AdenaMobileError } from "@adena-wallet/sdk/mobile";
import { AdenaMobileClient } from "@common/clients/wallet-client/adena-mobile/adena-mobile-client";
import {
  readPendingBroadcasts,
  writePendingBroadcasts,
} from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import RepositionModalContainer from "@layouts/pool/pool-reposition/containers/reposition-modal-container/RepoitionModalContainer";
import { DexEvent } from "@repositories/common";
import { CommonState } from "@states/index";

import { useAdenaMobileResumedAnswer } from "./use-adena-mobile-resumed-answer";

const ACCOUNT = {
  address: "g1mobile",
  publicKey: "A09OKtmcNNYLm6YoPJQxqEGK+Gcy",
  chainId: "dev.gnoswap",
  expiresAt: 1,
};
const mockMobile = {
  start: jest.fn(),
  // The SDK has already dropped an expired request, so none is restored after a reload.
  getState: () => ({ account: ACCOUNT, requests: [] }),
  subscribe: () => () => {},
  onResumedAnswer: () => () => {},
  signAndBroadcast: jest.fn(),
  signArbitrary: jest.fn(),
  disconnect: jest.fn(),
};

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  ...jest.requireActual("@common/clients/wallet-client/adena-mobile"),
  getAdenaMobile: () => mockMobile,
}));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage: (_e: unknown, _s: unknown, _d: unknown, txHash?: string) => ({ txHash }) }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));

jest.mock("@components/common/open-adena-mobile-button/OpenAdenaMobileButton", () => () => null);
jest.mock(
  "@layouts/pool/pool-reposition/components/reposition-broadcast-progress/RepositionBroadcastProgressState",
  () =>
    function MockState({ state, exit }: { state: string; exit?: () => void }) {
      return (
        <div>
          <span>{state}</span>
          {exit && <button onClick={exit}>Exit</button>}
        </div>
      );
    },
);
jest.mock("@layouts/pool/pool-reposition/components/reposition-modal/RepositionModal", () => {
  const Progress = jest.requireActual(
    "@layouts/pool/pool-reposition/components/reposition-broadcast-progress/RepositionBroadcastProgress",
  ).default;
  return function MockRepositionModal({ close, ...props }: { close: () => void }) {
    return (
      <div data-testid="reposition">
        <button onClick={close}>X</button>
        <Progress {...props} closeModal={close} swapAtoB tokenA={{ symbol: "A" }} tokenB={{ symbol: "B" }} />
      </div>
    );
  };
});

const REQUEST = { messages: [{ from_address: "g1mobile", to_address: "g1to", amount: "1ugnot" }], gasFee: "1" };
const client = new AdenaMobileClient("memo", mockMobile as unknown as AdenaMobile);
const expire = () =>
  mockMobile.signAndBroadcast.mockRejectedValueOnce(new AdenaMobileError("REQUEST_EXPIRED", "expired"));

let pageStore: ReturnType<typeof createStore>;

/** Mounts the app parts a reload starts again with: a fresh store, the modal and the resumed-answer hook. */
const loadPage = () => {
  cleanup();
  window.history.replaceState(null, "", "/swap");
  const store = createStore();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Provider store={store}>
      <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
    </Provider>
  );
  render(<ModalContainer />, { wrapper });
  pageStore = store;
  return renderHook(
    () => {
      useAdenaMobileResumedAnswer();
      return useBroadcastHandler();
    },
    { wrapper },
  ).result;
};

const send = (page: ReturnType<typeof loadPage>) =>
  act(() => page.current.processTx(() => client.sendTransaction(REQUEST), DexEvent.ASSET_SEND, {}));
const warning = () => screen.queryByText(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN.title);
const close = () => act(() => fireEvent.click(screen.getByRole("button", { name: "common:action.close" })));
const navigate = () => act(() => void Router.events.emit("routeChangeComplete", "/earn", { shallow: false }));
const escape = () => act(() => void fireEvent.keyDown(window, { key: "Escape" }));

beforeEach(() => {
  sessionStorage.clear();
  mockMobile.signAndBroadcast.mockReset();
});

it("warns again after a reload before the unknown outcome was dismissed, and not after it was", async () => {
  expire();
  await send(loadPage());
  expect(warning()).toBeInTheDocument();
  expect(readPendingBroadcasts()).toHaveLength(1);

  await act(async () => loadPage());
  expect(warning()).toBeInTheDocument();

  await close();
  expect(readPendingBroadcasts()).toEqual([]);
  await act(async () => loadPage());
  expect(warning()).not.toBeInTheDocument();
});

it.each([
  ["the close button", close],
  ["Escape", () => act(() => fireEvent.keyDown(document, { key: "Escape" }))],
])("forgets an unknown outcome once its warning is dismissed with %s", async (_, dismiss) => {
  expire();
  await send(loadPage());
  await dismiss();

  expect(warning()).not.toBeInTheDocument();
  expect(readPendingBroadcasts()).toEqual([]);
  await act(async () => loadPage());
  expect(warning()).not.toBeInTheDocument();
});

it("keeps the record of a transaction still in flight when an earlier warning is dismissed", async () => {
  expire();
  const page = loadPage();
  await send(page);
  mockMobile.signAndBroadcast.mockReturnValueOnce(new Promise(() => {}));
  void client.sendTransaction(REQUEST);
  const [inFlight] = readPendingBroadcasts().slice(-1);

  await close();

  expect(readPendingBroadcasts()).toEqual([inFlight]);
});

it("keeps an unknown outcome whose warning was never shown when another warning is dismissed", async () => {
  const page = loadPage();
  let expireLate: (error: Error) => void = () => undefined;
  mockMobile.signAndBroadcast.mockReturnValueOnce(new Promise((_, reject) => (expireLate = reject)));
  const unseen = act(() => page.current.processTx(() => client.sendTransaction(REQUEST), DexEvent.ASSET_SEND, {}));
  const [unseenRecord] = readPendingBroadcasts();
  // The user leaves the page before the wallet answers, so its result is not shown.
  act(() => {
    Router.events.emit("routeChangeComplete", "/earn", { shallow: false });
  });
  expireLate(new AdenaMobileError("REQUEST_EXPIRED", "expired"));
  await unseen;
  expect(warning()).not.toBeInTheDocument();

  expire();
  await send(page);
  await close();

  expect(readPendingBroadcasts()).toEqual([unseenRecord]);
});

it("keeps the record when the page changes before the warning is rendered", async () => {
  expire();
  const page = loadPage();
  await act(async () => {
    await page.current.processTx(() => client.sendTransaction(REQUEST), DexEvent.ASSET_SEND, {});
    Router.events.emit("routeChangeComplete", "/earn", { shallow: false });
  });
  expect(warning()).not.toBeInTheDocument();
  expect(readPendingBroadcasts()).toHaveLength(1);

  await act(async () => loadPage());
  expect(warning()).toBeInTheDocument();
  await close();
  expect(readPendingBroadcasts()).toEqual([]);
});

it("keeps the record when leaving the page closes a live or a restored warning", async () => {
  expire();
  await send(loadPage());
  await navigate();
  expect(readPendingBroadcasts()).toHaveLength(1);

  await act(async () => loadPage());
  expect(warning()).toBeInTheDocument();
  await navigate();
  expect(readPendingBroadcasts()).toHaveLength(1);

  await act(async () => loadPage());
  expect(warning()).toBeInTheDocument();
});

describe("an unknown outcome shown by Reposition", () => {
  const unknown = {
    code: 9001,
    status: "pending",
    type: "REPOSITION_CONFIRMATION_PENDING",
    message: "",
    data: null,
    pendingBroadcastId: "reposition",
  };
  const openReposition = async () => {
    loadPage();
    // Recorded when Reposition sent it on this page, so the startup check has nothing to show.
    writePendingBroadcasts(["reposition"]);
    act(() => {
      pageStore.set(CommonState.openedModal, true);
      pageStore.set(
        CommonState.modalContent,
        <RepositionModalContainer
          {...({} as React.ComponentProps<typeof RepositionModalContainer>)}
          removePosition={jest.fn().mockResolvedValue(unknown)}
          isSkipSwap={false}
        />,
      );
    });
    expect(await screen.findByText("CONFIRMATION_PENDING")).toBeInTheDocument();
  };
  const overlay = () => screen.getByTestId("reposition").parentElement?.nextElementSibling as Element;

  it.each([
    ["its close button", () => act(() => fireEvent.click(screen.getByRole("button", { name: "X" })))],
    ["its exit button", () => act(() => fireEvent.click(screen.getAllByRole("button", { name: "Exit" })[0]))],
    ["a click outside", () => act(() => fireEvent.click(overlay()))],
    ["Escape", escape],
  ])("is forgotten when the user closes it with %s", async (_, dismiss) => {
    await openReposition();
    await dismiss();

    expect(screen.queryByTestId("reposition")).not.toBeInTheDocument();
    expect(readPendingBroadcasts()).toEqual([]);
  });

  it("is kept when the page changes", async () => {
    await openReposition();
    await navigate();

    expect(screen.queryByTestId("reposition")).not.toBeInTheDocument();
    expect(readPendingBroadcasts()).toEqual(["reposition"]);
  });

  it("is kept when Escape closes it while another result hides it, and forgotten once seen and closed", async () => {
    const coverWithResult = () =>
      act(() => {
        pageStore.set(CommonState.transactionModalData, { status: "rejected" });
        pageStore.set(CommonState.openedTransactionModal, true);
      });

    await openReposition();
    await coverWithResult();
    await escape();
    expect(screen.queryByTestId("reposition")).not.toBeInTheDocument();
    expect(readPendingBroadcasts()).toEqual(["reposition"]);

    await openReposition();
    await coverWithResult();
    await close();
    expect(readPendingBroadcasts()).toEqual(["reposition"]);
    await escape();
    expect(readPendingBroadcasts()).toEqual([]);
  });
});
