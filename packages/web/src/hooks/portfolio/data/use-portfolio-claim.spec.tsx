import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";

import { WalletClient } from "@common/clients/wallet-client";
import { PortfolioRewardClaimTarget, PortfolioRewardSectionType, PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { PortfolioClaimError, preparePortfolioClaim } from "@services/portfolio-claim/portfolio-claim";
import { CommonState, WalletState } from "@states/index";
import { showTransactionApprovalModal } from "@utils/transaction-utils";
import { createDeferred } from "../../../test-utils/deferred";
import { usePortfolioClaim } from "./use-portfolio-claim";

type ClaimPromise = ReturnType<ReturnType<typeof usePortfolioClaim>["claim"]>;

const mockEventStore = {
  addEvent: jest.fn(),
  updatePendingEvents: jest.fn().mockResolvedValue([]),
  getEvent: jest.fn().mockReturnValue({ emitNumber: null }),
  emitEvent: jest.fn().mockResolvedValue(true),
};
const mockContext = {
  currentChainId: "chain",
  rpcProvider: {},
  transactionService: {},
  eventStore: mockEventStore,
  statusRepository: { getSyncInfo: jest.fn().mockResolvedValue({ height: 100 }) },
};
const mockEnqueueEvent = jest.fn();
const mockEnqueue = jest.fn();
const mockDequeue = jest.fn();
const mockCloseModal = jest.fn();
const mockFeedback = {
  broadcastLoading: jest.fn(),
  broadcastSuccess: jest.fn(),
  broadcastError: jest.fn(),
  broadcastRejected: jest.fn(),
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => mockContext,
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => {
    const eventStore = mockContext.eventStore;
    return {
      enqueueEvent: (options: {
        txHash: string;
        onUpdate: (status: string, data: string[] | null, errorType?: string) => Promise<void>;
        onEmit: (status: string) => Promise<void>;
      }) => {
        mockEnqueueEvent(options);
        eventStore.addEvent(
          options.txHash,
          (result: { status: string; data: string[] | null; errorType?: string }) => options.onUpdate(result.status, result.data, result.errorType),
          (result: { status: string }) => options.onEmit(result.status),
        );
      },
    };
  },
}));
jest.mock("@hooks/common/use-snackbar", () => ({
  useSnackbar: () => ({ enqueue: mockEnqueue, dequeue: mockDequeue }),
}));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: () => ({ closeModal: mockCloseModal }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ beginBroadcast: () => mockFeedback }),
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({
    getMessage: (_event: unknown, _status: unknown, data: { tokenAAmount?: string; tokenASymbol?: string }, txHash?: string) => ({
      txHash,
      description: [data.tokenAAmount, data.tokenASymbol].filter(Boolean).join(" "),
    }),
  }),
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
  accountNumber: "1",
  sequence: "2",
  publicKey: { "@type": "/tm.PubKeySecp256k1", value: "key" },
};
const target: PortfolioRewardClaimTarget = { id: "1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };
const rewardInvalidation = [
  { queryKey: [QUERY_KEY.portfolioRewards, "chain", "g1caller", "SWAP_FEES", "", true], exact: true },
  { cancelRefetch: false, throwOnError: true },
] as const;

function rewardData(
  section: PortfolioRewardSectionType,
  claimTarget: PortfolioRewardClaimTarget,
  amount: string,
  usdValue = "1",
): PortfolioRewardsModel {
  const token = { tokenPath: "ugnot", amount, decimals: 6, usdValue, usdCoverage: "COMPLETE" as const, claimTargetIds: [claimTarget.id] };
  const bucket = { usdValue, usdCoverage: "COMPLETE" as const, sections: [{ section, usdValue, usdCoverage: "COMPLETE" as const, tokens: [token] }] };
  return { claimable: bucket, claimed: bucket, claimTargets: [claimTarget] };
}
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
  claim: { messages: [], document, gasWanted: "1200", gasFee: "144" },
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
  mockFeedback.broadcastLoading.mockImplementation((content?: { description?: string }) => {
    const modal = { status: "loading" as const, description: content?.description || "" };
    store.set(CommonState.transactionModalData, modal);
    return modal;
  });
  mockCloseModal.mockImplementation(() => store.set(CommonState.transactionModalData, null));
  store.set(WalletState.account, {
    ...account,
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
  return { ...hook, wallet, invalidate, store, queryClient };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(preparePortfolioClaim).mockResolvedValue(prepared);
  mockContext.eventStore = mockEventStore;
  mockEventStore.getEvent.mockReturnValue({ emitNumber: null });
  mockContext.statusRepository.getSyncInfo.mockResolvedValue({ height: 100 });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("returns a limit without asking for approval or broadcasting", async () => {
  jest.mocked(preparePortfolioClaim).mockResolvedValue({ status: "limit" });
  const { result, wallet, invalidate } = setup();
  await act(async () => expect(await result.current.claim([target])).toEqual({ status: "limit" }));
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(wallet.sign).not.toHaveBeenCalled();
  expect(showTransactionApprovalModal).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
});

it.each(["rpc", "simulation", "insufficient", "wallet"] as const)("reports a %s preflight failure without opening the wallet", async kind => {
  jest.mocked(preparePortfolioClaim).mockRejectedValue(new PortfolioClaimError(kind, "preflight failed"));
  const { result, wallet, invalidate } = setup();
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({ kind });
  });
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(wallet.sign).not.toHaveBeenCalled();
  expect(showTransactionApprovalModal).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).toHaveBeenCalledWith(expect.objectContaining({
    title: kind === "insufficient" ? "common:btn.insuffiBal" : "Modal:confirm.claimError.preflight.title",
    description: kind === "insufficient" ? "Modal:confirm.general.failed.desc" : "Modal:confirm.claimError.preflight.desc",
  }));
  expect(invalidate).not.toHaveBeenCalled();
});

it.each([
  ["insufficient funds to pay transaction fee", "insufficient", "common:btn.insuffiBal"],
  ["insufficient funds", "insufficient", "common:btn.insuffiBal"],
  ["wallet unavailable", "wallet", "Modal:confirm.general.failed.title"],
])("routes wallet failure %s without guessing from the generic response code", async (message, kind, title) => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4001, status: "failure", type: "TRANSACTION_FAILED", message, data: null });
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({ kind });
  });
  expect(mockFeedback.broadcastError).toHaveBeenCalledWith(expect.objectContaining({ title }));
});

it.each([true, false])("routes wallet out of gas only for Claim All (claimAll: %s)", async claimAll => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4001, status: "failure", type: "TRANSACTION_FAILED", message: "out of gas", data: null });
  await act(async () => {
    if (claimAll) await expect(result.current.claim([target], { claimAll })).resolves.toEqual({ status: "limit" });
    else await expect(result.current.claim([target], { claimAll })).rejects.toMatchObject({ kind: "wallet" });
  });
  if (claimAll) expect(mockCloseModal).toHaveBeenCalled();
});

it("does not treat a generic Claim All wallet failure as out of gas", async () => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4001, status: "failure", type: "TRANSACTION_FAILED", message: "transaction failed", data: null });
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).rejects.toMatchObject({ kind: "wallet" });
  });
});

it("routes a thrown wallet out-of-gas error to split guidance", async () => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockRejectedValue(new Error("out of gas"));
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(mockCloseModal).toHaveBeenCalled();
});

it("preserves wallet rejection for Claim All even if the message mentions out of gas", async () => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4000, status: "failure", type: "TRANSACTION_REJECTED", message: "out of gas", data: null });
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).rejects.toMatchObject({ kind: "rejected" });
  });
  expect(mockFeedback.broadcastRejected).toHaveBeenCalled();
});

it("uses preflight feedback when the wallet account lookup fails before submission", async () => {
  const { result, wallet } = setup();
  wallet.getAccount.mockRejectedValue(new Error("wallet unavailable"));
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toThrow("wallet unavailable");
  });
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).toHaveBeenCalledWith(expect.objectContaining({
    title: "Modal:confirm.claimError.preflight.title",
    description: "Modal:confirm.claimError.preflight.desc",
  }));
});

it("does not ask for approval if the connected account changes during preflight", async () => {
  const deferred = createDeferred<typeof prepared>();
  jest.mocked(preparePortfolioClaim).mockReturnValue(deferred.promise);
  const { result, wallet, store } = setup();
  let pending!: ClaimPromise;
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

it("opens individual approval without a third account lookup and names an unpriced reward", async () => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4000, status: "failure", data: null });
  const options = { usdValue: null, subject: "GNS Protocol Fees (Launchpad)" };
  await act(async () => {
    await expect(result.current.claim([
      { id: "launch-gns-fee", type: "LAUNCH_PROTOCOL", tokenPath: "gno.land/r/gnoswap/gns.GNS" },
    ], options)).rejects.toMatchObject({ kind: "rejected" });
  });

  expect(mockFeedback.broadcastLoading).toHaveBeenCalledWith(expect.objectContaining({ description: options.subject }));
  expect(wallet.getAccount).toHaveBeenCalledTimes(2);
});

it.each([
  ["4138.831243455678003427", "$4,138.83 · Launchpad Rewards"],
  ["0.001", "<$0.01 · Launchpad Rewards"],
])("formats the claim estimate %s in both pending and rejected feedback", async (usdValue, description) => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4000, status: "failure", data: null });
  await act(async () => {
    await expect(result.current.claim([
      { id: "deposit-7", type: "LAUNCH_DEPOSIT", depositId: "7" },
    ], { usdValue, subject: "Launchpad Rewards" })).rejects.toMatchObject({ kind: "rejected" });
  });

  expect(mockFeedback.broadcastLoading).toHaveBeenCalledWith(expect.objectContaining({ description }));
  expect(mockFeedback.broadcastRejected).toHaveBeenCalledWith(expect.objectContaining({ description }));
});

it("tracks the accepted transaction without Promise.withResolvers and waits for chain confirmation", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Promise, "withResolvers")!;
  Object.defineProperty(Promise, "withResolvers", { ...descriptor, value: undefined });
  try {
    const { result, wallet, invalidate } = setup();
    let pending!: ClaimPromise;
    act(() => { pending = result.current.claim([target]); });
    await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledWith(
      "txhash", expect.any(Function), expect.any(Function),
    ));
    expect(mockEnqueueEvent).toHaveBeenCalledWith(expect.objectContaining({
      txHash: "txhash",
      action: DexEvent.CLAIM_FEE,
      checkWugnotTransfer: true,
      requireMountedScope: true,
      formatData: expect.any(Function),
    }));
    expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
    expect(result.current.isClaiming).toBe(true);
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
    const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
    await act(async () => {
      await onUpdate({ status: "SUCCESS" });
      await expect(pending).resolves.toEqual({ status: "success" });
    });
    expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
    expect(mockFeedback.broadcastSuccess).toHaveBeenCalled();
    expect(wallet.sign).not.toHaveBeenCalled();
    invalidate.mockClear();
    await act(async () => { await onEmit({ status: "SUCCESS" }); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [QUERY_KEY.positions] });
  } finally {
    Object.defineProperty(Promise, "withResolvers", descriptor);
  }
});

it("keeps polling the submitted chain if the user changes networks before confirmation", async () => {
  const { result, store, invalidate } = setup();
  let pending!: ClaimPromise;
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
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(pending).resolves.toEqual({ status: "success" });
    await onEmit({ status: "SUCCESS" });
  });
  expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
  expect(clearIntervalSpy).toHaveBeenCalledWith(setIntervalSpy.mock.results[0].value);
});

it("tracks the original store when the wallet answers after a network round trip", async () => {
  const { result, wallet, store, unmount } = setup();
  const response = createDeferred<{ code: number; status: string; data: { hash: string } }>();
  wallet.sendTransaction.mockReturnValue(response.promise);
  const setIntervalSpy = jest.spyOn(window, "setInterval");
  const replacementStore = { ...mockEventStore, addEvent: jest.fn(), updatePendingEvents: jest.fn() };
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(wallet.sendTransaction).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
    unmount();
    mockContext.eventStore = replacementStore;
    store.set(WalletState.account, current => current ? { ...current, chainId: "chain" } : current);
    response.resolve({ code: 0, status: "success", data: { hash: "txhash" } });
  });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  expect(replacementStore.addEvent).not.toHaveBeenCalled();
  expect(setIntervalSpy).toHaveBeenCalled();
  expect(mockEventStore.updatePendingEvents).toHaveBeenCalled();
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(claim).resolves.toEqual({ status: "success" });
    await onEmit({ status: "SUCCESS" });
  });
});

it("does not show the old transaction result on another chain", async () => {
  const { result, store, invalidate } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
  });
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(claim).resolves.toEqual({ status: "success" });
    await onEmit({ status: "SUCCESS" });
  });
  expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
  expect(mockCloseModal).toHaveBeenCalled();
  expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
});

it.each(["SUCCESS", "FAILED"] as const)(
  "does not overwrite a different transaction modal when the claim receipt reports %s",
  async status => {
    const { result, store, invalidate } = setup();
    let claim!: ClaimPromise;
    act(() => { claim = result.current.claim([target]); });
    const outcome = claim.catch(error => error);
    await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
    const replacement = { status: "loading" as const, description: "Another transaction" };
    const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
    await act(async () => {
      store.set(CommonState.transactionModalData, replacement);
      await onUpdate({ status });
      await expect(outcome).resolves.toMatchObject(status === "SUCCESS" ? { status: "success" } : { kind: "confirmation" });
      await onEmit({ status });
    });

    expect(store.get(CommonState.transactionModalData)).toBe(replacement);
    expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
    expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
    expect(mockCloseModal).not.toHaveBeenCalled();
    if (status === "SUCCESS") {
      expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
    }
  },
);

it.each([true, false])("preserves a replacement modal while the wallet responds (accepted: %s)", async accepted => {
  const { result, wallet, store } = setup();
  const response = createDeferred<unknown>();
  wallet.sendTransaction.mockReturnValue(response.promise);
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(wallet.sendTransaction).toHaveBeenCalledTimes(1));
  const replacement = { status: "loading" as const, description: "Another transaction" };
  await act(async () => {
    store.set(CommonState.transactionModalData, replacement);
    response.resolve(accepted
      ? { code: 0, status: "success", data: { hash: "txhash" } }
      : { code: 4000, status: "failure", data: null });
  });
  if (accepted) {
    await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
    const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
    await act(async () => {
      await onUpdate({ status: "SUCCESS" });
      await expect(outcome).resolves.toMatchObject({ status: "success" });
      await onEmit({ status: "SUCCESS" });
    });
  } else {
    await expect(outcome).resolves.toMatchObject({ kind: "rejected" });
  }
  expect(store.get(CommonState.transactionModalData)).toBe(replacement);
  expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastRejected).not.toHaveBeenCalled();
});

it("does not close an unrelated loading modal with the same description after a claim timeout", async () => {
  jest.useFakeTimers();
  const { result, store } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const claimModal = store.get(CommonState.transactionModalData);
  expect(claimModal?.status).toBe("loading");
  if (claimModal?.status !== "loading") throw new Error("Expected a pending claim modal");
  const replacement = { ...claimModal };
  await act(async () => {
    store.set(CommonState.transactionModalData, replacement);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(await outcome).toMatchObject({ name: "ClaimConfirmationPending" });
  });
  expect(store.get(CommonState.transactionModalData)).toBe(replacement);
  expect(mockCloseModal).not.toHaveBeenCalled();
});

it("continues tracking a detached receipt after the UI timeout and waits for indexing before emitting", async () => {
  jest.useFakeTimers();
  const { result, store, invalidate } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
    jest.advanceTimersByTime(60_000);
  });
  await act(async () => { expect(await outcome).toMatchObject({ name: "ClaimConfirmationPending" }); });
  expect(result.current.isClaiming).toBe(false);
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  mockEventStore.getEvent.mockReturnValue({ emitNumber: 101 });
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    jest.advanceTimersByTime(30_000);
    await Promise.resolve();
  });
  expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
  expect(mockEventStore.emitEvent).not.toHaveBeenCalled();
  mockContext.statusRepository.getSyncInfo.mockResolvedValue({ height: 101 });
  await act(async () => {
    jest.advanceTimersByTime(30_000);
    await Promise.resolve();
  });
  expect(mockEventStore.emitEvent).toHaveBeenCalledWith("txhash");
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
});

it.each(["SUCCESS", "FAILED"] as const)("rechecks a late %s receipt on the original store without resending", async status => {
  jest.useFakeTimers();
  const { result, store, invalidate, wallet, rerender } = setup();
  const replacementStore = { ...mockEventStore, updatePendingEvents: jest.fn() };
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
    jest.advanceTimersByTime(60_000);
  });
  await act(async () => { await outcome; });
  act(() => {
    mockContext.eventStore = replacementStore;
    store.set(WalletState.account, current => current ? { ...current, chainId: "chain" } : current);
    rerender();
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9 * 60_000);
  });
  const callsAtDeadline = mockEventStore.updatePendingEvents.mock.calls.length;
  await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
  expect(mockEventStore.updatePendingEvents).toHaveBeenCalledTimes(callsAtDeadline);
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({
      name: "ClaimConfirmationPending",
      txHash: "txhash",
    });
  });
  expect(mockEventStore.updatePendingEvents).toHaveBeenCalledTimes(callsAtDeadline + 1);
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);

  const [, onUpdate] = mockEventStore.addEvent.mock.calls[0];
  mockEventStore.updatePendingEvents.mockImplementationOnce(async () => {
    await onUpdate({ status });
    return [];
  });
  const other = { ...target, id: "2", positionId: "2" };
  await act(async () => {
    await expect(result.current.claim([target, other])).resolves.toEqual({ status: "rechecked" });
  });
  expect(mockEventStore.updatePendingEvents).toHaveBeenCalledTimes(callsAtDeadline + 2);
  expect(replacementStore.updatePendingEvents).not.toHaveBeenCalled();
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  expect(mockDequeue).toHaveBeenCalled();
  if (status === "SUCCESS") {
    expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
  } else {
    expect(invalidate).not.toHaveBeenCalled();
  }
  expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
  if (status === "SUCCESS") {
    await act(async () => {
      await expect(result.current.claim([target, other])).rejects.toMatchObject({ kind: "wallet" });
    });
  } else {
    jest.mocked(preparePortfolioClaim).mockResolvedValueOnce({ status: "limit" });
    await act(async () => {
      await expect(result.current.claim([target, other])).resolves.toEqual({ status: "limit" });
    });
  }
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
});

it("continues tracking when a detached poll rejects", async () => {
  const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockEventStore.updatePendingEvents.mockRejectedValueOnce(new Error("RPC unavailable"));
  const { result, store } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
  });
  await waitFor(() => expect(warning).toHaveBeenCalledWith("Could not poll detached claim", expect.any(Error)));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(claim).resolves.toEqual({ status: "success" });
    await onEmit({ status: "SUCCESS" });
  });
});

it("releases the UI on an unknown receipt, prevents overlapping claims, and refreshes a late success", async () => {
  jest.useFakeTimers();
  const { result, wallet, invalidate } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    jest.advanceTimersByTime(60_000);
  });
  await act(async () => {
    expect(await outcome).toMatchObject({ name: "ClaimConfirmationPending", txHash: "txhash" });
  });
  expect(result.current.isClaiming).toBe(false);
  expect(mockCloseModal).toHaveBeenCalled();
  expect(mockEnqueue).toHaveBeenCalledWith(
    { txHash: "txhash" },
    expect.objectContaining({ type: "pending" }),
  );
  expect(mockFeedback.broadcastError).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({
      name: "ClaimConfirmationPending",
      txHash: "txhash",
    });
  });
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);

  const other = { ...target, id: "2", positionId: "2" };
  wallet.sendTransaction.mockResolvedValue({ code: 0, status: "success", data: { hash: "other-hash" } });
  let independent!: ClaimPromise;
  act(() => { independent = result.current.claim([other]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(2));
  const [, onOtherUpdate, onOtherEmit] = mockEventStore.addEvent.mock.calls[1];
  await act(async () => {
    await onOtherUpdate({ status: "SUCCESS" });
    await expect(independent).resolves.toEqual({ status: "success" });
    await onOtherEmit({ status: "SUCCESS" });
  });
  invalidate.mockClear();
  mockFeedback.broadcastSuccess.mockClear();
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await onEmit({ status: "SUCCESS" });
  });
  expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
  expect(mockDequeue).toHaveBeenCalled();
  expect(mockFeedback.broadcastSuccess).not.toHaveBeenCalled();
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(2);
});

it("tracks a wallet-reported on-chain failure with a hash until RPC confirms it", async () => {
  const { result, wallet, invalidate } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4001, status: "failure", data: { hash: "txhash" } });
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(claim).resolves.toEqual({ status: "success" });
    await onEmit({ status: "SUCCESS" });
  });
  expect(invalidate).toHaveBeenCalledWith(...rewardInvalidation);
});

it("does not refresh after an on-chain failure", async () => {
  const { result, invalidate } = setup();
  let pending!: ClaimPromise;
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

it.each([
  [true, "/std.OutOfGasError", "limit"],
  [false, "/std.OutOfGasError", "confirmation"],
  [true, "/vm.OtherError", "confirmation"],
  [true, undefined, "confirmation"],
] as const)("routes confirmed failure by evidence and Claim All scope (%s, %s)", async (claimAll, errorType, expected) => {
  const { result, invalidate } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target], { claimAll }); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "FAILED", data: [], errorType });
    if (expected === "limit") expect(await outcome).toEqual({ status: "limit" });
    else expect(await outcome).toMatchObject({ kind: expected });
    await onEmit({ status: "FAILED" });
  });
  expect(invalidate).not.toHaveBeenCalled();
  if (expected === "limit") expect(mockCloseModal).toHaveBeenCalled();
});

it("routes an out-of-gas wallet result with a hash only after failure confirmation", async () => {
  const { result, wallet } = setup();
  wallet.sendTransaction.mockResolvedValue({ code: 4001, status: "failure", type: "TRANSACTION_FAILED", message: "out of gas", data: { hash: "txhash" } });
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target], { claimAll: true }); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "FAILED", data: [] });
    await expect(claim).resolves.toEqual({ status: "limit" });
    await onEmit({ status: "FAILED" });
  });
});

it("surfaces a late Claim All out-of-gas receipt once for its wallet and targets", async () => {
  jest.useFakeTimers();
  const { result, wallet, store } = setup();
  const other = { ...target, id: "2", positionId: "2" };
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target], { claimAll: true }); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => { jest.advanceTimersByTime(60_000); });
  await act(async () => { await outcome; });
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "FAILED", data: [], errorType: "/std.OutOfGasError" });
    await onEmit({ status: "FAILED" });
  });

  jest.mocked(preparePortfolioClaim).mockResolvedValue({ status: "limit" });
  await act(async () => {
    await expect(result.current.claim([other], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(2);
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, address: "g1other" } : current);
  });
  wallet.getAccount.mockResolvedValue({ status: "success", data: { ...account, address: "g1other" } });
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(3);
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, address: account.address } : current);
  });
  wallet.getAccount.mockResolvedValue({ status: "success", data: account });
  await act(async () => {
    await expect(result.current.claim([target, other], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(3);
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(4);
});

it("surfaces a late out-of-gas receipt discovered by manual recheck without resubmitting", async () => {
  jest.useFakeTimers();
  const { result, wallet, store } = setup();
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target], { claimAll: true }); });
  const outcome = claim.catch(error => error);
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "another-chain" } : current);
    jest.advanceTimersByTime(60_000);
  });
  await act(async () => { await outcome; });
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, chainId: "chain" } : current);
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(10 * 60_000); });
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  mockEventStore.updatePendingEvents.mockImplementationOnce(async () => {
    await onUpdate({ status: "FAILED", data: [], errorType: "/std.OutOfGasError" });
    return [];
  });
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).resolves.toEqual({ status: "limit" });
    await onEmit({ status: "FAILED" });
  });
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(1);
});

it("remeasures an edited social-wallet memo before sending, without signing during preflight", async () => {
  const { result, wallet } = setup("SOCIAL_WALLET");
  const updated = { ...prepared, claim: { ...prepared.claim, document: { ...document, memo: "edited" }, gasFee: "145" } };
  jest.mocked(preparePortfolioClaim).mockResolvedValueOnce(prepared).mockResolvedValueOnce(updated);
  jest.mocked(showTransactionApprovalModal)
    .mockResolvedValueOnce({ ...document, memo: "edited" })
    .mockResolvedValueOnce({ ...document, memo: "edited" });
  let pending!: ClaimPromise;
  act(() => { pending = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(2);
  expect(showTransactionApprovalModal).toHaveBeenCalledTimes(2);
  expect(wallet.sendTransaction).toHaveBeenCalledWith(expect.objectContaining({ memo: "edited", gasFee: "145" }));
  expect(wallet.sign).not.toHaveBeenCalled();
  const [, onUpdate] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => { await onUpdate({ status: "SUCCESS" }); await pending; });
});

it("reports edited social-wallet memo preflight failures before submission", async () => {
  const { result, wallet } = setup("SOCIAL_WALLET");
  jest.mocked(preparePortfolioClaim)
    .mockResolvedValueOnce(prepared)
    .mockRejectedValueOnce(new PortfolioClaimError("rpc", "RPC timeout"));
  jest.mocked(showTransactionApprovalModal).mockResolvedValueOnce({ ...document, memo: "edited" });
  await act(async () => {
    await expect(result.current.claim([target])).rejects.toMatchObject({ kind: "rpc" });
  });
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  expect(mockFeedback.broadcastError).toHaveBeenCalledWith(expect.objectContaining({
    title: "Modal:confirm.claimError.preflight.title",
    description: "Modal:confirm.claimError.preflight.desc",
  }));
});

it("preserves Claim All scope when re-simulating an edited approval", async () => {
  const { result, wallet } = setup("SOCIAL_WALLET");
  jest.mocked(preparePortfolioClaim).mockResolvedValueOnce(prepared).mockResolvedValueOnce({ status: "limit" });
  jest.mocked(showTransactionApprovalModal).mockResolvedValueOnce({ ...document, memo: "edited" });
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).resolves.toEqual({ status: "limit" });
  });
  expect(preparePortfolioClaim).toHaveBeenCalledTimes(2);
  expect(preparePortfolioClaim).toHaveBeenNthCalledWith(1, expect.objectContaining({ claimAll: true }));
  expect(preparePortfolioClaim).toHaveBeenNthCalledWith(2, expect.objectContaining({ claimAll: true, memo: "edited" }));
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
});

// The query client accepts either a key or a filter object.
function invalidatedKey(filters: unknown): readonly unknown[] {
  if (Array.isArray(filters)) return filters;
  if (filters && typeof filters === "object" && "queryKey" in filters && Array.isArray(filters.queryKey)) return filters.queryKey;
  return [];
}

it("reconciles claimed sections on exponential offsets without broadcasting again", async () => {
  jest.useFakeTimers();
  const { result, wallet, invalidate, queryClient } = setup();
  const fee: PortfolioRewardClaimTarget = { ...target, tokenAmounts: [{ tokenPath: "ugnot", amount: "100" }] };
  const governance: PortfolioRewardClaimTarget = { id: "governance", type: "GOV_EMISSION" };
  const feeKey = [QUERY_KEY.portfolioRewards, "chain", account.address, "SWAP_FEES", "", true] as const;
  const governanceKey = [QUERY_KEY.portfolioRewards, "chain", account.address, "GNS_DELEGATION_REWARDS", "", true] as const;
  queryClient.setQueryData(feeKey, rewardData("SWAP_FEES", fee, "100"));
  queryClient.setQueryData(governanceKey, rewardData("GNS_DELEGATION_REWARDS", governance, "100"));
  let feeCalls = 0;
  let governanceCalls = 0;
  invalidate.mockImplementation(async filters => {
    const key = invalidatedKey(filters);
    if (key?.[0] !== QUERY_KEY.portfolioRewards) return;
    if (key[3] === "SWAP_FEES") {
      feeCalls += 1;
      const amount = feeCalls >= 2 ? "99" : "100";
      const updatedFee = { ...fee, tokenAmounts: [{ tokenPath: "ugnot", amount }] };
      queryClient.setQueryData(feeKey, rewardData("SWAP_FEES", updatedFee, amount, "999"));
    } else if (key[3] === "GNS_DELEGATION_REWARDS") {
      governanceCalls += 1;
      queryClient.setQueryData(governanceKey, rewardData("GNS_DELEGATION_REWARDS", governance, "100", "999"));
    }
  });

  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([fee, governance]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await expect(claim).resolves.toEqual({ status: "success" });
  });
  expect([...result.current.refreshingTargetIds].sort()).toEqual(["1", "governance"]);
  expect([feeCalls, governanceCalls]).toEqual([1, 1]);
  await act(async () => {
    await expect(result.current.claim([governance])).rejects.toMatchObject({ kind: "wallet" });
  });
  jest.mocked(preparePortfolioClaim).mockResolvedValueOnce({ status: "limit" });
  await act(async () => {
    await expect(result.current.claim([{ ...fee, id: "unrelated", positionId: "2" }])).resolves.toEqual({ status: "limit" });
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(1_999); });
  expect([feeCalls, governanceCalls]).toEqual([1, 1]);
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect([...result.current.refreshingTargetIds]).toEqual(["governance"]);
  expect([feeCalls, governanceCalls]).toEqual([2, 2]);
  await act(async () => { await jest.advanceTimersByTimeAsync(4_000); });
  expect([feeCalls, governanceCalls]).toEqual([2, 3]);
  await act(async () => { await jest.advanceTimersByTimeAsync(8_000); });
  expect([feeCalls, governanceCalls]).toEqual([2, 4]);
  await act(async () => { await jest.advanceTimersByTimeAsync(16_000); });
  expect([feeCalls, governanceCalls]).toEqual([2, 5]);
  await act(async () => { await jest.advanceTimersByTimeAsync(32_000); });
  expect([feeCalls, governanceCalls]).toEqual([2, 6]);
  expect([...result.current.refreshingTargetIds]).toEqual([]);
  await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
  expect([feeCalls, governanceCalls]).toEqual([2, 6]);
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  const rewardKeys = invalidate.mock.calls.map(([filters]) => invalidatedKey(filters)).filter(key => key[0] === QUERY_KEY.portfolioRewards);
  expect(rewardKeys.every(key => key[1] === "chain" && key[2] === account.address)).toBe(true);
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
});

it("keeps the claim locked when a pre-confirmation read settles and the final refresh is pending", async () => {
  jest.useFakeTimers();
  const { result, queryClient, invalidate, wallet } = setup();
  const key = rewardInvalidation[0].queryKey;
  const data = rewardData("SWAP_FEES", target, "1");
  queryClient.setQueryData(key, data);
  const stale = createDeferred<PortfolioRewardsModel>();
  const fresh = createDeferred<PortfolioRewardsModel>();
  const initial = queryClient.fetchQuery({ queryKey: key, queryFn: () => stale.promise }).catch(() => undefined);
  let attempts = 0;
  invalidate.mockImplementation(async filters => {
    if (invalidatedKey(filters)[0] !== QUERY_KEY.portfolioRewards) return;
    await queryClient.fetchQuery({ queryKey: key, queryFn: async () => {
      if (++attempts < 6) throw new Error("refresh unavailable");
      return fresh.promise;
    } });
  });
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target], { claimAll: true }); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await claim;
    stale.resolve(data);
    await initial;
    await jest.advanceTimersByTimeAsync(62_000);
  });
  expect([...result.current.refreshingTargetIds]).toEqual([target.id]);
  await act(async () => {
    await expect(result.current.claim([target], { claimAll: true })).rejects.toMatchObject({ kind: "wallet" });
    fresh.resolve(data);
    await jest.advanceTimersByTimeAsync(0);
  });
  expect([...result.current.refreshingTargetIds]).toEqual([]);
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
});

it("releases an unchanged target after a later valid query update only for the captured wallet", async () => {
  jest.useFakeTimers();
  const { result, queryClient } = setup();
  const governance: PortfolioRewardClaimTarget = { id: "governance", type: "GOV_EMISSION" };
  const key = [QUERY_KEY.portfolioRewards, "chain", account.address, "GNS_DELEGATION_REWARDS", "", true] as const;
  queryClient.setQueryData(key, rewardData("GNS_DELEGATION_REWARDS", governance, "100"));
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([governance]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await claim;
    await jest.advanceTimersByTimeAsync(62_000);
  });
  expect([...result.current.refreshingTargetIds]).toEqual(["governance"]);
  act(() => {
    queryClient.setQueryData([QUERY_KEY.portfolioRewards, "chain", "other-wallet", "GNS_DELEGATION_REWARDS", "", true],
      rewardData("GNS_DELEGATION_REWARDS", governance, "1"));
  });
  expect([...result.current.refreshingTargetIds]).toEqual(["governance"]);
  act(() => { queryClient.setQueryData(key, null); });
  expect([...result.current.refreshingTargetIds]).toEqual(["governance"]);
  act(() => {
    queryClient.setQueryData(key, rewardData("GNS_DELEGATION_REWARDS", governance, "100"));
  });
  expect([...result.current.refreshingTargetIds]).toEqual([]);
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
});

it("resolves a missing-baseline target when a later successful section update confirms its disappearance", async () => {
  jest.useFakeTimers();
  const { result, queryClient, wallet } = setup();
  const governance: PortfolioRewardClaimTarget = { id: "governance", type: "GOV_EMISSION" };
  const key = [QUERY_KEY.portfolioRewards, "chain", account.address, "GNS_DELEGATION_REWARDS", "", true] as const;
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([governance]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await claim;
    await jest.advanceTimersByTimeAsync(62_000);
  });
  expect([...result.current.refreshingTargetIds]).toEqual([governance.id]);
  act(() => {
    const data = rewardData("GNS_DELEGATION_REWARDS", governance, "0");
    queryClient.setQueryData(key, { ...data, claimTargets: [] });
  });
  expect([...result.current.refreshingTargetIds]).toEqual([]);
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
});

it("cancels scoped refresh timers and state when the wallet changes during an in-flight query", async () => {
  jest.useFakeTimers();
  const { result, store, invalidate } = setup();
  const request = createDeferred<void>();
  invalidate.mockImplementation(async filters => {
    if (invalidatedKey(filters)[0] === QUERY_KEY.portfolioRewards) await request.promise;
  });
  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await claim;
  });
  expect([...result.current.refreshingTargetIds]).toEqual([target.id]);
  act(() => {
    store.set(WalletState.account, current => current ? { ...current, address: "another-wallet" } : current);
  });
  expect([...result.current.refreshingTargetIds]).toEqual([]);
  await act(async () => {
    request.resolve();
    await jest.advanceTimersByTimeAsync(120_000);
  });
  const rewardCalls = invalidate.mock.calls.filter(([filters]) => invalidatedKey(filters)[0] === QUERY_KEY.portfolioRewards);
  expect(rewardCalls).toHaveLength(1);
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
});

it.each(["unmount", "wallet change"])("refreshes the original wallet when indexing finishes after %s", async exit => {
  jest.useFakeTimers();
  const { result, invalidate, queryClient, store, unmount } = setup();
  invalidate.mockRestore();
  const key = rewardInvalidation[0].queryKey;
  const otherKey = [QUERY_KEY.portfolioRewards, "chain", "another-wallet", "SWAP_FEES", "", true];
  const before = rewardData("SWAP_FEES", target, "1");
  const after = rewardData("SWAP_FEES", { ...target, tokenAmounts: [] }, "0");
  const queryFn = jest.fn().mockResolvedValue(before);
  const otherQueryFn = jest.fn().mockResolvedValue(before);
  await queryClient.fetchQuery({ queryKey: key, queryFn });
  await queryClient.fetchQuery({ queryKey: otherKey, queryFn: otherQueryFn });

  let claim!: ClaimPromise;
  act(() => { claim = result.current.claim([target]); });
  await waitFor(() => expect(mockEventStore.addEvent).toHaveBeenCalledTimes(1));
  const [, onUpdate, onEmit] = mockEventStore.addEvent.mock.calls[0];
  await act(async () => {
    await onUpdate({ status: "SUCCESS" });
    await claim;
  });
  if (exit === "unmount") unmount();
  else act(() => {
    store.set(WalletState.account, current => current ? { ...current, address: "another-wallet" } : current);
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
  expect(queryClient.getQueryData(key)).toEqual(before);

  queryFn.mockResolvedValue(after);
  await act(async () => { await onEmit({ status: "SUCCESS" }); });
  await waitFor(() => expect(queryClient.getQueryData(key)).toEqual(after));
  expect(otherQueryFn).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryData(otherKey)).toEqual(before);
});
