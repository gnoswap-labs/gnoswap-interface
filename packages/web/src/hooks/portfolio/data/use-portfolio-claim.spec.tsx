import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";

import { WalletClient } from "@common/clients/wallet-client";
import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { PortfolioClaimError, preparePortfolioClaim } from "@services/portfolio-claim/portfolio-claim";
import { WalletState } from "@states/index";
import { showTransactionApprovalModal } from "@utils/transaction-utils";
import { usePortfolioClaim } from "./use-portfolio-claim";

const mockEventStore = { addEvent: jest.fn(), updatePendingEvents: jest.fn().mockResolvedValue([]) };
const mockFeedback = {
  broadcastLoading: jest.fn(),
  broadcastSuccess: jest.fn(),
  broadcastError: jest.fn(),
  broadcastRejected: jest.fn(),
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    currentChainId: "chain",
    rpcProvider: {},
    transactionService: {},
    eventStore: mockEventStore,
  }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ beginBroadcast: () => mockFeedback }),
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage: (_event: unknown, _status: unknown, _data: unknown, txHash?: string) => ({ txHash }) }),
}));
jest.mock("@services/portfolio-claim/portfolio-claim", () => ({
  ...jest.requireActual("@services/portfolio-claim/portfolio-claim"),
  preparePortfolioClaim: jest.fn(),
}));
jest.mock("@utils/transaction-utils", () => ({
  ...jest.requireActual("@utils/transaction-utils"),
  showTransactionApprovalModal: jest.fn(),
}));

const account = {
  address: "g1caller",
  chainId: "chain",
  status: "ACTIVE" as const,
  coins: "10000000ugnot",
  accountNumber: 1,
  sequence: 2,
  publicKey: { "@type": "/tm.PubKeySecp256k1", value: "key" },
};
const target: PortfolioRewardClaimTarget = { id: "1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };
const document = {
  chain_id: "chain",
  account_number: "1",
  sequence: "2",
  fee: { amount: [{ denom: "ugnot", amount: "" }], gas: "" },
  msgs: [],
  memo: "original memo",
};
const prepared = {
  status: "ready" as const,
  claim: { messages: [], document, gasWanted: 1200, gasFee: 144 },
};

function setup(walletType: "ADENA" | "SOCIAL_WALLET" = "ADENA") {
  const wallet = {
    getWalletType: jest.fn().mockReturnValue(walletType),
    getAccount: jest.fn().mockResolvedValue({ status: "success", data: account }),
    addEstablishedSite: jest.fn().mockResolvedValue({ status: "success" }),
    sendTransaction: jest.fn().mockResolvedValue({ code: 0, status: "success", data: { hash: "txhash" } }),
    sign: jest.fn(),
  };
  const store = createStore();
  store.set(WalletState.account, {
    ...account,
    balances: [],
    publicKeyType: account.publicKey["@type"],
    publicKeyValue: account.publicKey.value,
    email: "",
  });
  store.set(WalletState.client, wallet as unknown as WalletClient);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>
  );
  const hook = renderHook(() => usePortfolioClaim(), { wrapper });
  return { ...hook, wallet, invalidate, store };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(preparePortfolioClaim).mockResolvedValue(prepared);
});

afterEach(() => jest.restoreAllMocks());

it("returns a limit without asking for approval or broadcasting", async () => {
  jest.mocked(preparePortfolioClaim).mockResolvedValue({ status: "limit" });
  const { result, wallet, invalidate } = setup();
  await act(async () => expect(await result.current.claim([target])).toEqual({ status: "limit" }));
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(wallet.sign).not.toHaveBeenCalled();
  expect(showTransactionApprovalModal).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
});

it.each(["rpc", "insufficient"] as const)("reports a %s preflight failure without opening the wallet", async kind => {
  jest.mocked(preparePortfolioClaim).mockRejectedValue(new PortfolioClaimError(kind, "preflight failed"));
  const { result, wallet, invalidate } = setup();
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({ kind });
  });
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(wallet.sign).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).toHaveBeenCalledWith(expect.objectContaining({
    title: kind === "insufficient" ? "common:btn.insuffiBal" : "Modal:confirm.general.failed.title",
  }));
  expect(invalidate).not.toHaveBeenCalled();
});

it("does not ask for approval if the connected account changes during preflight", async () => {
  const deferred = Promise.withResolvers<typeof prepared>();
  jest.mocked(preparePortfolioClaim).mockReturnValue(deferred.promise);
  const { result, wallet, store } = setup();
  let pending!: Promise<{ status: "success" | "limit" }>;
  act(() => { pending = result.current.claim([target]); });
  const outcome = pending.catch(error => error);
  await waitFor(() => expect(preparePortfolioClaim).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, address: "g1other" } : current);
    deferred.resolve(prepared);
  });
  await act(async () => expect(await outcome).toMatchObject({ kind: "wallet" }));
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(showTransactionApprovalModal).not.toHaveBeenCalled();
});

it("reports a wallet rejection without treating it as a size limit", async () => {
  const { result, wallet, invalidate } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4000, status: "failure", data: null });
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({ kind: "rejected" });
  });
  expect(mockFeedback.broadcastRejected).toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
  expect(wallet.sign).not.toHaveBeenCalled();
});

it("tracks the accepted transaction without Promise.withResolvers and waits for chain confirmation", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Promise, "withResolvers")!;
  Object.defineProperty(Promise, "withResolvers", { ...descriptor, value: undefined });
  try {
    const { result, wallet, invalidate } = setup();
    let pending!: Promise<{ status: "success" | "limit" }>;
    act(() => { pending = result.current.claim([target]); });
    await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledWith(
      "txhash", expect.any(Function), expect.any(Function),
    ));
    expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
    expect(result.current.isClaiming).toBe(true);
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
    const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
    await act(async () => {
      await onUpdate({ status: "SUCCESS" });
      await expect(pending).resolves.toEqual({ status: "success" });
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [QUERY_KEY.portfolioRewards] });
    expect(mockFeedback.broadcastSuccess).toHaveBeenCalled();
    expect(wallet.sign).not.toHaveBeenCalled();
    invalidate.mockClear();
    await act(async () => { await onEmit({ status: "SUCCESS" }); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [QUERY_KEY.portfolioRewards] });
  } finally {
    Object.defineProperty(Promise, "withResolvers", descriptor);
  }
});

it("keeps polling the submitted chain if the user changes networks before confirmation", async () => {
  const { result, store, invalidate } = setup();
  let pending!: Promise<{ status: "success" | "limit" }>;
  act(() => { pending = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const setIntervalSpy = jest.spyOn(window, "setInterval");
  const clearIntervalSpy = jest.spyOn(window, "clearInterval");
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
  });
  expect(setIntervalSpy).toHaveBeenCalled();
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "chain" } : current);
  });
  expect(clearIntervalSpy).not.toHaveBeenCalled();
  const poll = setIntervalSpy.mock.calls[0][0];
  expect(typeof poll).toBe("function");
  if (typeof poll === "function") poll();
  expect(mockEventStore.updatePendingEvents).toHaveBeenCalled();
  const [, onUpdate] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(pending).resolves.toEqual({ status: "success" });
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: [QUERY_KEY.portfolioRewards] });
  expect(clearIntervalSpy).toHaveBeenCalledWith(setIntervalSpy.mock.results[0].value);
});

it("does not refresh after an on-chain failure", async () => {
  const { result, invalidate } = setup();
  let pending!: Promise<{ status: "success" | "limit" }>;
  act(() => { pending = result.current.claim([target]); });
  const outcome = pending.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "FAILED" });
    expect(await outcome).toBeInstanceOf(PortfolioClaimError);
    await onEmit({ status: "FAILED" });
  });
  expect(invalidate).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).toHaveBeenCalled();
});

it("remeasures an edited social-wallet memo before sending, without signing during preflight", async () => {
  const { result, wallet } = setup("SOCIAL_WALLET");
  const updated = { ...prepared, claim: { ...prepared.claim, document: { ...document, memo: "edited" }, gasFee: 145 } };
  jest.mocked(preparePortfolioClaim).mockResolvedValueOnce(prepared).mockResolvedValueOnce(updated);
  jest.mocked(showTransactionApprovalModal)
    .mockResolvedValueOnce({ ...document, memo: "edited" })
    .mockResolvedValueOnce({ ...document, memo: "edited" });
  let pending!: Promise<{ status: "success" | "limit" }>;
  act(() => { pending = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(2);
  expect(showTransactionApprovalModal).toHaveBeenCalledTimes(2);
  expect(wallet.sendTransaction).toHaveBeenCalledWith(expect.objectContaining({ memo: "edited", gasFee: 145 }));
  expect(wallet.sign).not.toHaveBeenCalled();
  const [, onUpdate] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => { await onUpdate({ status: "SUCCESS" }); await pending; });
});
