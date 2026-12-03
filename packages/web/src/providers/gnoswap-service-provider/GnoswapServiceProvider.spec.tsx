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

const createFakeProvider = () => ({ getStatus: jest.fn() } as unknown as GnoProvider);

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
  const snapshots: ContextSnapshot[] = [];

  const result = render(
    <JotaiProvider store={store}>
      <GnoswapServiceProvider>
        <ContextProbe onSnapshot={snapshot => snapshots.push(snapshot)} />
      </GnoswapServiceProvider>
    </JotaiProvider>,
  );

  return {
    ...result,
    store,
    snapshots,
    latestSnapshot: () => snapshots[snapshots.length - 1],
  };
};

describe("GnoswapServiceProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders children immediately with gnoswapApiClient while RPC is pending, then injects rpcProvider on resolve", async () => {
    const deferred = createDeferred<GnoProvider>();
    const fakeProvider = createFakeProvider();
    mockCreateProvider.mockReturnValue(deferred.promise);

    const { latestSnapshot } = renderProvider();

    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(latestSnapshot()).toEqual({
      hasApiClient: true,
      rpcProvider: null,
      initialized: false,
    });
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);
    expect(mockCreateProvider).toHaveBeenCalledWith("https://rpc.test4.gno.land", { fallbackRpcUrl: undefined });

    await act(async () => {
      deferred.resolve(fakeProvider);
      await deferred.promise;
    });

    await waitFor(() => {
      expect(latestSnapshot()).toEqual({
        hasApiClient: true,
        rpcProvider: fakeProvider,
        initialized: true,
      });
    });
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);
  });

  it("isolates the previous chain rpcProvider immediately on chain switch and injects the new provider on resolve", async () => {
    const chain1Attempt = createDeferred<GnoProvider>();
    const chain2Attempt = createDeferred<GnoProvider>();
    const chain1Provider = createFakeProvider();
    const chain2Provider = createFakeProvider();

    mockCreateProvider.mockReturnValueOnce(chain1Attempt.promise).mockReturnValueOnce(chain2Attempt.promise);

    const { store, latestSnapshot } = renderProvider();

    await act(async () => {
      chain1Attempt.resolve(chain1Provider);
      await chain1Attempt.promise;
    });

    await waitFor(() => {
      expect(latestSnapshot().rpcProvider).toBe(chain1Provider);
      expect(latestSnapshot().initialized).toBe(true);
    });

    act(() => {
      store.set(WalletState.account, createAccount("test3"));
    });

    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(latestSnapshot()).toEqual({
      hasApiClient: true,
      rpcProvider: null,
      initialized: false,
    });
    expect(mockCreateProvider).toHaveBeenCalledTimes(2);
    expect(mockCreateProvider).toHaveBeenLastCalledWith("https://rpc.test3.gno.land", { fallbackRpcUrl: undefined });

    await act(async () => {
      chain2Attempt.resolve(chain2Provider);
      await chain2Attempt.promise;
    });

    await waitFor(() => {
      expect(latestSnapshot()).toEqual({
        hasApiClient: true,
        rpcProvider: chain2Provider,
        initialized: true,
      });
    });
  });

  it("ignores stale resolve and reject from the previous chain after switching chains", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const chain1Attempt = createDeferred<GnoProvider>();
    const chain2Attempt = createDeferred<GnoProvider>();
    const chain3Attempt = createDeferred<GnoProvider>();
    const staleProvider = createFakeProvider();
    const chain3Provider = createFakeProvider();

    mockCreateProvider
      .mockReturnValueOnce(chain1Attempt.promise)
      .mockReturnValueOnce(chain2Attempt.promise)
      .mockReturnValueOnce(chain3Attempt.promise);

    const { store, latestSnapshot } = renderProvider();

    // Switch from test4 to test3 while test4 is still pending.
    act(() => {
      store.set(WalletState.account, createAccount("test3"));
    });

    // Late resolve from test4 must be ignored.
    await act(async () => {
      chain1Attempt.resolve(staleProvider);
      await chain1Attempt.promise;
    });

    expect(latestSnapshot().rpcProvider).toBeNull();
    expect(latestSnapshot().initialized).toBe(false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Switch back to test4 while test3 is still pending.
    act(() => {
      store.set(WalletState.account, createAccount("test4"));
    });

    // Late reject from test3 must be ignored and must not show the error screen.
    await act(async () => {
      chain2Attempt.reject(new Error("stale chain failure"));
      await chain2Attempt.promise.catch(() => undefined);
    });

    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(latestSnapshot().rpcProvider).toBeNull();

    // Current chain attempt resolves normally.
    await act(async () => {
      chain3Attempt.resolve(chain3Provider);
      await chain3Attempt.promise;
    });

    await waitFor(() => {
      expect(latestSnapshot().rpcProvider).toBe(chain3Provider);
      expect(latestSnapshot().initialized).toBe(true);
    });
  });

  it("does not re-create GnoProvider or unmount children when walletAccount becomes null on the same chain", async () => {
    const deferred = createDeferred<GnoProvider>();
    const fakeProvider = createFakeProvider();
    mockCreateProvider.mockReturnValue(deferred.promise);

    sessionStorage.setItem("connected-wallet", "connected");
    sessionStorage.setItem("account_info", JSON.stringify(createAccount("test4")));

    const { store, latestSnapshot } = renderProvider();

    await act(async () => {
      deferred.resolve(fakeProvider);
      await deferred.promise;
    });

    await waitFor(() => {
      expect(latestSnapshot().rpcProvider).toBe(fakeProvider);
    });
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);

    act(() => {
      store.set(WalletState.account, null);
    });

    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(mockCreateProvider).toHaveBeenCalledTimes(1);
    expect(latestSnapshot().rpcProvider).toBe(fakeProvider);
    expect(latestSnapshot().initialized).toBe(true);
  });

  it("shows RpcConnectionFailed on RPC failure, avoids children flicker during Retry, and recovers on success", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const firstAttempt = createDeferred<GnoProvider>();
    const secondAttempt = createDeferred<GnoProvider>();
    const recoveredProvider = createFakeProvider();

    mockCreateProvider.mockReturnValueOnce(firstAttempt.promise).mockReturnValueOnce(secondAttempt.promise);

    const { latestSnapshot } = renderProvider();

    expect(screen.getByTestId("probe")).toBeInTheDocument();

    await act(async () => {
      firstAttempt.reject(new Error("RPC unreachable"));
      await firstAttempt.promise.catch(() => undefined);
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText("Unable to reach the network")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("probe")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(mockCreateProvider).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByTestId("probe")).not.toBeInTheDocument();

    await act(async () => {
      secondAttempt.resolve(recoveredProvider);
      await secondAttempt.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("probe")).toBeInTheDocument();
      expect(latestSnapshot()).toEqual({
        hasApiClient: true,
        rpcProvider: recoveredProvider,
        initialized: true,
      });
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
