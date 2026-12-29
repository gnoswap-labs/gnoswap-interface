import { act, renderHook } from "@testing-library/react";

import type { ResumedAnswer } from "@adena-wallet/sdk/mobile";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";

import { useAdenaMobileResumedAnswer } from "./use-adena-mobile-resumed-answer";

let mockListener: (answer: ResumedAnswer) => void;
const mockBroadcast = { broadcastSuccess: jest.fn(), broadcastRejected: jest.fn(), broadcastError: jest.fn() };
const mockBegin = () => mockBroadcast;

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  OUTCOME_UNKNOWN_CODES: ["TRANSACTION_PENDING", "REQUEST_EXPIRED", "NOT_CONNECTED", "CANCELED"],
  getAdenaMobile: () => ({
    onResumedAnswer: (listener: typeof mockListener) => {
      mockListener = listener;
      return () => {};
    },
  }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ beginBroadcast: mockBegin }) }));

const answer = (response: Partial<ResumedAnswer["response"]>, method = "sign-and-broadcast") =>
  ({ request: { method }, response }) as ResumedAnswer;

it.each([
  [answer({ status: "success", data: { hash: "H" } }), "broadcastSuccess"],
  [answer({ status: "failure", data: { hash: "H" }, error: { code: "TRANSACTION_PENDING", message: "" } }), "broadcastSuccess"],
  [answer({ status: "failure", error: { code: "USER_REJECTED", message: "" } }), "broadcastRejected"],
  [answer({ status: "failure", error: { code: "TRANSACTION_FAILED", message: "" } }), "broadcastError"],
  [answer({ status: "success", data: {} }, "sign-arbitrary"), null],
])("shows the result of a transaction answered after a reload (%#)", (resumed, expected) => {
  jest.clearAllMocks();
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
  jest.clearAllMocks();
  renderHook(() => useAdenaMobileResumedAnswer());
  act(() => mockListener(resumed));

  expect(mockBroadcast.broadcastError).toHaveBeenCalledWith(shown);
});
