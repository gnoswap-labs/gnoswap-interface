import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { WalletState } from "@states/index";

import { useAdenaMobileResumedConnect } from "./use-adena-mobile-resumed-connect";

type State = { status: "disconnected" | "connecting" | "connected" };

let mockState: State;
const mockListeners = new Set<(state: State) => void>();
const mockStart = jest.fn();
jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  getAdenaMobile: () => ({
    start: mockStart,
    getState: () => mockState,
    subscribe: (listener: (state: State) => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  }),
  hasAdenaMobileSession: () => mockState.status === "connected",
}));

const emit = (status: State["status"]) =>
  act(() => {
    mockState = { status };
    mockListeners.forEach(listener => listener(mockState));
  });

describe("useAdenaMobileResumedConnect", () => {
  const onConnected = jest.fn();
  let store: ReturnType<typeof createStore>;

  const setup = (status: State["status"]) => {
    mockState = { status };
    store = createStore();
    renderHook(() => useAdenaMobileResumedConnect(onConnected), {
      wrapper: ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockListeners.clear();
  });

  it("connects once when the wallet approves after a reload", () => {
    setup("connecting");
    expect(mockStart).toHaveBeenCalled();
    emit("connecting");
    expect(onConnected).not.toHaveBeenCalled();

    emit("connected");
    emit("connected");
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the connection failed", () => {
    setup("connecting");
    emit("disconnected");
    emit("connected");
    expect(onConnected).not.toHaveBeenCalled();
  });

  it("does not replace a wallet connected meanwhile", () => {
    setup("connecting");
    act(() => store.set(WalletState.client, { getWalletType: () => "ADENA" } as unknown as WalletClient));
    emit("connected");
    expect(onConnected).not.toHaveBeenCalled();
  });

  it("does not take a session this tab did not ask for", () => {
    setup("connected");
    expect(mockListeners.size).toBe(0);
    expect(onConnected).not.toHaveBeenCalled();
  });
});
