import { act, renderHook } from "@testing-library/react";

import { WalletClient } from "@common/clients/wallet-client";

import { useAdenaMobileSession } from "./use-adena-mobile-session";

type Account = { address: string; chainId: string } | null;

let mockAccount: Account;
const mockListeners = new Set<() => void>();
jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  getAdenaMobile: () => ({
    getState: () => ({ account: mockAccount }),
    subscribe: (listener: () => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  }),
}));

const emit = (account: Account) =>
  act(() => {
    mockAccount = account;
    mockListeners.forEach(listener => listener());
  });
const clientOf = (type: string) => ({ getWalletType: () => type }) as unknown as WalletClient;

describe("useAdenaMobileSession", () => {
  const onReplaced = jest.fn();
  const onEnded = jest.fn();
  const clientOnce = clientOf("ADENA_MOBILE");
  const first = { address: "g1first", chainId: "dev.gnoswap" };

  beforeEach(() => {
    jest.clearAllMocks();
    mockListeners.clear();
    mockAccount = first;
  });

  it("disconnects once when the session ends, not when a request changes the state", () => {
    renderHook(() => useAdenaMobileSession(clientOnce, onReplaced, onEnded));
    emit({ ...first });
    expect(onEnded).not.toHaveBeenCalled();

    emit(null);
    emit(null);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onReplaced).not.toHaveBeenCalled();
  });

  it("reloads the account when another tab replaced it", () => {
    renderHook(() => useAdenaMobileSession(clientOnce, onReplaced, onEnded));
    emit({ ...first, address: "g1second" });
    expect(onReplaced).toHaveBeenCalledTimes(1);
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("disconnects a session that ended before the client was set", () => {
    mockAccount = null;
    renderHook(() => useAdenaMobileSession(clientOnce, onReplaced, onEnded));
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("ignores other wallets", () => {
    renderHook(() => useAdenaMobileSession(clientOf("ADENA"), onReplaced, onEnded));
    expect(mockListeners.size).toBe(0);
  });
});
