import { act, renderHook } from "@testing-library/react";

import type { ResumedAnswer } from "@adena-wallet/sdk/mobile";

import { useAdenaMobileResumedAnswer } from "./use-adena-mobile-resumed-answer";

let mockListener: (answer: ResumedAnswer) => void;
const mockBroadcast = { broadcastSuccess: jest.fn(), broadcastRejected: jest.fn(), broadcastError: jest.fn() };
const mockBegin = () => mockBroadcast;

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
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
