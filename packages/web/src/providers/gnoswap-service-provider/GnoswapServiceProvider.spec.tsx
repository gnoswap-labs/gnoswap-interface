import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { AccountModel } from "@models/account/account-model";
import { WalletState } from "@states/index";

import GnoswapServiceProvider from "./GnoswapServiceProvider";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  DEFAULT_CHAIN_ID: "test4",
  DEFAULT_CHAIN_RPC_URL: "https://rpc.test4.gno.land",
  DEFAULT_CHAIN_API_URL: "https://test4.api.gnoswap.io",
  DEFAULT_CHAIN_ROUTER_URL: "https://test4.route.gnoswap.io",
  SUPPORT_CHAIN_IDS: ["test4", "test3"],
}));

jest.mock("@common/clients/gno-provider/gno-provider", () => ({
  GnoProvider: {
    create: jest.fn(),
  },
}));

const mockCreateProvider = GnoProvider.create as jest.Mock;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

const createDeferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const createFakeProvider = (verifyDeferred: Deferred<void> = createDeferred<void>()) => {
  const provider = {
    verifyConnection: jest.fn(() => verifyDeferred.promise),
  } as unknown as GnoProvider;
  return { provider, verifyDeferred };
};

const createAccount = (chainId: string): AccountModel => ({
  status: "ACTIVE",
  address: "g1testaddress",
  balances: [],
  publicKeyType: "",
  publicKeyValue: "",
  accountNumber: 1,
  sequence: 1,
  chainId,
  email: "",
});

interface ContextSnapshot {
  initialized: boolean;
  hasApiClient: boolean;
  rpcProvider: GnoProvider | null;
}

const ContextProbe: React.FC<{ onSnapshot: (snapshot: ContextSnapshot) => void }> = ({ onSnapshot }) => {
  const { initialized, gnoswapApiClient, rpcProvider } = useGnoswapContext();

  onSnapshot({
    initialized,
    hasApiClient: gnoswapApiClient !== null,
    rpcProvider,
  });

  return <div data-testid="probe" />;
};

const renderProvider = (store = createStore()) => {
  let latestSnapshot: ContextSnapshot | null = null;
  const utils = render(
    <JotaiProvider store={store}>
      <GnoswapServiceProvider>
        <ContextProbe
          onSnapshot={snapshot => {
            latestSnapshot = snapshot;
          }}
        />
      </GnoswapServiceProvider>
    </JotaiProvider>,
  );
  return {
    ...utils,
    store,
    getLatestSnapshot: () => latestSnapshot,
  };
};

describe("GnoswapServiceProvider", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    mockCreateProvider.mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("mounts children with non-null API and RPC clients without waiting on verifyConnection", async () => {
    const { provider, verifyDeferred } = createFakeProvider();
    mockCreateProvider.mockResolvedValueOnce(provider);

    const { getLatestSnapshot } = renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId("probe")).toBeTruthy();
    });

    expect(getLatestSnapshot()).toEqual({
      initialized: true,
      hasApiClient: true,
      rpcProvider: provider,
    });
    expect(provider.verifyConnection).toHaveBeenCalledTimes(1);

    await act(async () => {
      verifyDeferred.resolve();
      await verifyDeferred.promise;
    });

    expect(screen.getByTestId("probe")).toBeTruthy();
  });

  it("swaps clients atomically on chain switch and ignores stale verifyConnection failures", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const first = createFakeProvider();
    const second = createFakeProvider();
    mockCreateProvider.mockResolvedValueOnce(first.provider).mockResolvedValueOnce(second.provider);

    const store = createStore();
    const { getLatestSnapshot } = renderProvider(store);

    await waitFor(() => {
      expect(getLatestSnapshot()?.rpcProvider).toBe(first.provider);
    });

    act(() => {
      store.set(WalletState.account, createAccount("test3"));
    });

    await waitFor(() => {
      expect(getLatestSnapshot()?.rpcProvider).toBe(second.provider);
    });

    await act(async () => {
      first.verifyDeferred.reject(new Error("stale chain failure"));
      await Promise.resolve();
    });

    expect(screen.getByTestId("probe")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    await act(async () => {
      second.verifyDeferred.resolve();
      await second.verifyDeferred.promise;
    });

    expect(getLatestSnapshot()?.rpcProvider).toBe(second.provider);
  });

  it("keeps children mounted without recreating provider when wallet disconnects on the same chain", async () => {
    const { provider, verifyDeferred } = createFakeProvider();
    verifyDeferred.resolve();
    mockCreateProvider.mockResolvedValueOnce(provider);

    sessionStorage.setItem("connected-wallet", "connected");
    sessionStorage.setItem("account_info", JSON.stringify(createAccount("test4")));

    const store = createStore();
    const { getLatestSnapshot } = renderProvider(store);

    await waitFor(() => {
      expect(getLatestSnapshot()?.rpcProvider).toBe(provider);
    });
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);

    act(() => {
      store.set(WalletState.account, null);
    });

    expect(screen.getByTestId("probe")).toBeTruthy();
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);
  });

  it("shows RpcConnectionFailed when verifyConnection fails and coalesces retry clicks until verification succeeds", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const first = createFakeProvider();
    const second = createFakeProvider();
    mockCreateProvider.mockResolvedValueOnce(first.provider).mockResolvedValueOnce(second.provider);

    const { getLatestSnapshot } = renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId("probe")).toBeTruthy();
    });

    await act(async () => {
      first.verifyDeferred.reject(new Error("RPC unreachable"));
      await Promise.resolve();
    });

    const retryButton = await screen.findByRole("button", { name: /retry/i });
    expect(screen.queryByTestId("probe")).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(mockCreateProvider).toHaveBeenCalledTimes(2);
    });

    // While retry verifyConnection is still pending, keep the error screen without flickering children.
    expect(screen.queryByTestId("probe")).toBeNull();
    expect(retryButton).toHaveProperty("disabled", true);
    fireEvent.click(retryButton);
    expect(mockCreateProvider).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.verifyDeferred.resolve();
      await second.verifyDeferred.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("probe")).toBeTruthy();
    });
    expect(getLatestSnapshot()).toEqual({
      initialized: true,
      hasApiClient: true,
      rpcProvider: second.provider,
    });
  });
});
