import { act, renderHook } from "@testing-library/react";
import { getDefaultStore } from "jotai";

import type { MobileState, ResumedAnswer } from "@adena-wallet/sdk/mobile";
import { readPendingBroadcasts, writePendingBroadcasts } from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { CommonState } from "@states/index";

import { useAdenaMobileResumedAnswer } from "./use-adena-mobile-resumed-answer";

let mockListener: (answer: ResumedAnswer) => void;
let mockStateListener: (state: MobileState) => void;
let mockRequests: MobileState["requests"] = [];
const mockBroadcast = { broadcastSuccess: jest.fn(), broadcastRejected: jest.fn(), broadcastError: jest.fn() };
const mockBegin = () => mockBroadcast;

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  OUTCOME_UNKNOWN_CODES: ["TRANSACTION_PENDING", "REQUEST_EXPIRED", "NOT_CONNECTED", "CANCELED"],
  getAdenaMobile: () => ({
    start: () => {},
    getState: () => ({ requests: mockRequests }),
    subscribe: (listener: typeof mockStateListener) => {
      mockStateListener = listener;
      return () => {};
    },
    onResumedAnswer: (listener: typeof mockListener) => {
      mockListener = listener;
      return () => {};
    },
  }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ beginBroadcast: mockBegin }) }));

const answer = (response: Partial<ResumedAnswer["response"]>, method = "sign-and-broadcast", id = "1") =>
  ({ request: { id, method }, response }) as ResumedAnswer;
const request = (id: string, method: MobileState["requests"][number]["method"] = "sign-and-broadcast") => ({
  id,
  method,
  expiresAt: 0,
  sent: true,
});
const setRequests = (requests: MobileState["requests"]) => mockStateListener({ requests } as MobileState);

beforeEach(() => {
  jest.clearAllMocks();
  Object.values(mockBroadcast).forEach(mock => mock.mockReset());
  mockRequests = [];
  sessionStorage.clear();
  getDefaultStore().set(CommonState.openedTransactionModal, false);
});

it.each([
  [answer({ status: "success", data: { hash: "H" } }), "broadcastSuccess"],
  [answer({ status: "failure", data: { hash: "H" }, error: { code: "TRANSACTION_PENDING", message: "" } }), "broadcastSuccess"],
  [answer({ status: "failure", error: { code: "USER_REJECTED", message: "" } }), "broadcastRejected"],
  [answer({ status: "failure", error: { code: "TRANSACTION_FAILED", message: "" } }), "broadcastError"],
  [answer({ status: "success", data: {} }, "sign-arbitrary"), null],
])("shows the result of a transaction answered after a reload (%#)", (resumed, expected) => {
  renderHook(() => useAdenaMobileResumedAnswer());
  act(() => mockListener(resumed));

  Object.entries(mockBroadcast).forEach(([name, shown]) => expect(shown).toHaveBeenCalledTimes(name === expected ? 1 : 0));
});

it.each([
  [answer({ status: "failure", error: { code: "REQUEST_EXPIRED", message: "" } }), BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN],
  [answer({ status: "failure", error: { code: "TRANSACTION_PENDING", message: "" } }), BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN],
  [
    answer({ status: "failure", data: { hash: "" }, error: { code: "TRANSACTION_PENDING", message: "" } }),
    BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN,
  ],
  [answer({ status: "failure", error: { code: "TRANSACTION_FAILED", message: "" } }), BROADCAST_ERROR_VALUE.DEFAULT],
])("tells a possibly sent transaction from a failed one after a reload (%#)", (resumed, shown) => {
  renderHook(() => useAdenaMobileResumedAnswer());
  act(() => mockListener(resumed));

  expect(mockBroadcast.broadcastError).toHaveBeenCalledWith(shown);
});

describe("a transaction restored after a reload", () => {
  it("is shown as possibly sent when it ends without an answer", async () => {
    mockRequests = [request("1"), request("2", "sign-arbitrary")];
    renderHook(() => useAdenaMobileResumedAnswer());

    await act(async () => {
      setRequests([request("2", "sign-arbitrary")]);
      setRequests([]);
    });

    expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
    expect(mockBroadcast.broadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
  });

  it("shows only its answer when one arrives", async () => {
    mockRequests = [request("1")];
    renderHook(() => useAdenaMobileResumedAnswer());

    // The SDK removes the request, then delivers its answer in the same call.
    await act(async () => {
      setRequests([]);
      mockListener(answer({ status: "success", data: { hash: "H" } }));
    });

    expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
    expect(mockBroadcast.broadcastError).not.toHaveBeenCalled();
  });

  it("leaves requests made on this page to their own callers", async () => {
    renderHook(() => useAdenaMobileResumedAnswer());

    await act(async () => {
      setRequests([request("live")]);
      setRequests([]);
    });

    expect(mockBroadcast.broadcastError).not.toHaveBeenCalled();
  });

  it.each([
    ["the session expired", []],
    ["it was past its recovery window", [request("2", "sign-arbitrary")]],
  ])("is shown as possibly sent once when the SDK dropped it at startup because %s", (_, requests) => {
    writePendingBroadcasts(["sent"]);
    mockRequests = requests;
    renderHook(() => useAdenaMobileResumedAnswer());

    expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
    expect(mockBroadcast.broadcastError).toHaveBeenCalledWith({
      ...BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN,
      pendingBroadcastIds: ["sent"],
    });
    expect(readPendingBroadcasts()).toEqual([]);

    renderHook(() => useAdenaMobileResumedAnswer());
    expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
  });

  it("warns once and keeps one record when the SDK drops an earlier request but restores a later one", async () => {
    writePendingBroadcasts(["first", "second"]);
    mockRequests = [request("2")];
    renderHook(() => useAdenaMobileResumedAnswer());

    expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
    expect(mockBroadcast.broadcastError).toHaveBeenCalledWith({
      ...BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN,
      pendingBroadcastIds: ["second"],
    });
    expect(readPendingBroadcasts()).toHaveLength(1);

    await act(async () => {
      setRequests([]);
      mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "2"));
    });
    expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
    expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
    expect(readPendingBroadcasts()).toEqual([]);
  });

  describe("with the real result modal", () => {
    const store = getDefaultStore();
    const shown = (status: string) => () => {
      store.set(CommonState.transactionModalData, { status } as CommonState.TransactionModal);
      store.set(CommonState.openedTransactionModal, true);
    };
    const visible = () =>
      store.get(CommonState.openedTransactionModal) ? store.get(CommonState.transactionModalData)?.status : null;
    const close = async () => {
      const { result } = renderHook(() => useTransactionConfirmModal());
      await act(async () => result.current.closeModal());
    };

    beforeEach(() => {
      store.set(CommonState.transactionModalData, null);
      mockBroadcast.broadcastError.mockImplementation(shown("error"));
      mockBroadcast.broadcastSuccess.mockImplementation(shown("success"));
    });

    it("keeps the warning until it is closed, then shows the answer of another request", async () => {
      writePendingBroadcasts(["first", "second"]);
      mockRequests = [request("2")];
      renderHook(() => useAdenaMobileResumedAnswer());
      expect(visible()).toBe("error");

      await act(async () => {
        setRequests([]);
        mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "2"));
      });
      expect(visible()).toBe("error");

      await close();
      expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
      expect(visible()).toBe("success");
    });

    const reload = (requests: MobileState["requests"]) => {
      store.set(CommonState.openedTransactionModal, false);
      store.set(CommonState.transactionModalData, null);
      mockRequests = requests;
      return renderHook(() => useAdenaMobileResumedAnswer());
    };

    it("warns again after a reload when a queued warning was never seen", async () => {
      writePendingBroadcasts(["first", "second"]);
      const { unmount } = reload([request("1"), request("2")]);

      await act(async () => {
        setRequests([request("2")]);
        mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "1"));
      });
      await act(async () => setRequests([]));
      expect(visible()).toBe("success");
      expect(readPendingBroadcasts()).toHaveLength(2);

      unmount();
      jest.clearAllMocks();
      reload([]);
      expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);
      expect(mockBroadcast.broadcastError).toHaveBeenCalledWith({
        ...BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN,
        pendingBroadcastIds: ["first", "second"],
      });
      expect(visible()).toBe("error");

      await close();
      expect(readPendingBroadcasts()).toEqual([]);
    });

    it("keeps a startup warning until it is closed, also across a reload", async () => {
      writePendingBroadcasts(["sent"]);
      const { unmount } = reload([]);
      expect(visible()).toBe("error");
      expect(readPendingBroadcasts()).toEqual(["sent"]);

      unmount();
      const { unmount: unmountAgain } = reload([]);
      expect(visible()).toBe("error");
      expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(2);

      await close();
      expect(readPendingBroadcasts()).toEqual([]);
      unmountAgain();
      reload([]);
      expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(2);
    });

    it("waits for a transaction the user started since the reload instead of replacing its modal", async () => {
      reload([request("1")]);
      act(() => shown("loading")());

      await act(async () => {
        setRequests([]);
        mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "1"));
      });
      expect(mockBroadcast.broadcastSuccess).not.toHaveBeenCalled();
      expect(visible()).toBe("loading");

      await close();
      expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
      expect(visible()).toBe("success");
    });

    it("moves on to the next result when showing one fails", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      mockBroadcast.broadcastError.mockImplementationOnce(() => {
        throw new Error("render failed");
      });
      writePendingBroadcasts(["dropped", "restored"]);
      reload([request("1")]);
      expect(mockBroadcast.broadcastError).toHaveBeenCalledTimes(1);

      await act(async () => {
        setRequests([]);
        mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "1"));
      });
      expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
      expect(visible()).toBe("success");
    });

    it("shows a warning queued behind another result once that one is closed", async () => {
      mockRequests = [request("1"), request("2")];
      renderHook(() => useAdenaMobileResumedAnswer());

      await act(async () => {
        setRequests([request("2")]);
        mockListener(answer({ status: "success", data: { hash: "H" } }, "sign-and-broadcast", "1"));
      });
      expect(visible()).toBe("success");
      await act(async () => setRequests([]));
      expect(visible()).toBe("success");

      await close();
      expect(mockBroadcast.broadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.OUTCOME_UNKNOWN);
      expect(visible()).toBe("error");
    });
  });

  it("keeps its record while the SDK still tracks it, and clears it with the answer", async () => {
    writePendingBroadcasts(["sent"]);
    mockRequests = [request("1")];
    renderHook(() => useAdenaMobileResumedAnswer());

    expect(mockBroadcast.broadcastError).not.toHaveBeenCalled();
    expect(readPendingBroadcasts()).toEqual(["sent"]);

    await act(async () => {
      setRequests([]);
      mockListener(answer({ status: "success", data: { hash: "H" } }));
    });
    expect(mockBroadcast.broadcastSuccess).toHaveBeenCalledWith({ txHash: "H" });
    expect(readPendingBroadcasts()).toEqual([]);
  });
});
