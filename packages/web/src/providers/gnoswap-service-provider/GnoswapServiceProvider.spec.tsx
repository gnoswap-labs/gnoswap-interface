import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { WalletState } from "@states/index";

import GnoswapServiceProvider from "./GnoswapServiceProvider";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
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

  return (
    <div data-testid="probe">
      <span data-testid="initialized">{String(initialized)}</span>
      <span data-testid="has-api-client">{String(gnoswapApiClient !== null)}</span>
      <span data-testid="has-rpc-provider">{String(rpcProvider !== null)}</span>
    </div>
  );
};

describe("GnoswapServiceProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("renders children immediately with gnoswapApiClient while RPC connection is still pending", () => {
    const deferred = createDeferred<GnoProvider>();
    mockCreateProvider.mockReturnValue(deferred.promise);

    const snapshots: ContextSnapshot[] = [];
    const store = createStore();

    render(
      <JotaiProvider store={store}>
        <GnoswapServiceProvider>
          <ContextProbe onSnapshot={snapshot => snapshots.push(snapshot)} />
        </GnoswapServiceProvider>
      </JotaiProvider>,
    );

    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(screen.getByTestId("has-api-client")).toHaveTextContent("true");
    expect(screen.getByTestId("has-rpc-provider")).toHaveTextContent("false");
    expect(screen.getByTestId("initialized")).toHaveTextContent("false");

    const latest = snapshots[snapshots.length - 1];
    expect(latest.hasApiClient).toBe(true);
    expect(latest.rpcProvider).toBeNull();
    expect(latest.initialized).toBe(false);
  });

  it("injects rpcProvider and sets initialized to true once RPC connection resolves", async () => {
    const deferred = createDeferred<GnoProvider>();
    mockCreateProvider.mockReturnValue(deferred.promise);

    const fakeProvider = { getStatus: jest.fn() } as unknown as GnoProvider;
    const snapshots: ContextSnapshot[] = [];
    const store = createStore();

    render(
      <JotaiProvider store={store}>
        <GnoswapServiceProvider>
          <ContextProbe onSnapshot={snapshot => snapshots.push(snapshot)} />
        </GnoswapServiceProvider>
      </JotaiProvider>,
    );

    expect(screen.getByTestId("initialized")).toHaveTextContent("false");

    await act(async () => {
      deferred.resolve(fakeProvider);
      await deferred.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("initialized")).toHaveTextContent("true");
      expect(screen.getByTestId("has-rpc-provider")).toHaveTextContent("true");
    });

    const latest = snapshots[snapshots.length - 1];
    expect(latest.rpcProvider).toBe(fakeProvider);
    expect(latest.initialized).toBe(true);
  });

  it("shows RpcConnectionFailed on RPC failure and retries when clicking Retry", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const firstAttempt = createDeferred<GnoProvider>();
    const secondAttempt = createDeferred<GnoProvider>();
    const recoveredProvider = { getStatus: jest.fn() } as unknown as GnoProvider;

    mockCreateProvider
      .mockReturnValueOnce(firstAttempt.promise)
      .mockReturnValueOnce(secondAttempt.promise);

    const store = createStore();

    render(
      <JotaiProvider store={store}>
        <GnoswapServiceProvider>
          <ContextProbe onSnapshot={() => undefined} />
        </GnoswapServiceProvider>
      </JotaiProvider>,
    );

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
    expect(screen.getByTestId("probe")).toBeInTheDocument();
    expect(screen.getByTestId("initialized")).toHaveTextContent("false");

    await act(async () => {
      secondAttempt.resolve(recoveredProvider);
      await secondAttempt.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("initialized")).toHaveTextContent("true");
      expect(screen.getByTestId("has-rpc-provider")).toHaveTextContent("true");
    });

    consoleErrorSpy.mockRestore();
  });

  it("keeps children mounted when walletAccount becomes null after initial session is ready", async () => {
    const deferred = createDeferred<GnoProvider>();
    mockCreateProvider.mockReturnValue(deferred.promise);

    const store = createStore();
    sessionStorage.setItem("connected-wallet", "connected");
    sessionStorage.setItem(
      "account_info",
      JSON.stringify({
        address: "g1testaddress",
        chainId: "portal-loop",
        status: "ACTIVE",
        coins: "0ugnot",
        accountNumber: 1,
        sequence: 1,
        publicKey: null,
      }),
    );

    render(
      <JotaiProvider store={store}>
        <GnoswapServiceProvider>
          <ContextProbe onSnapshot={() => undefined} />
        </GnoswapServiceProvider>
      </JotaiProvider>,
    );

    expect(screen.getByTestId("probe")).toBeInTheDocument();

    act(() => {
      store.set(WalletState.account, null);
    });

    expect(screen.getByTestId("probe")).toBeInTheDocument();
  });
});
