import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import ModalContainer from "@containers/modal-container/ModalContainer";
import { closeResult, closeResultAndExpectToStay, Providers, push, resetTxFlowMocks } from "@test/tx-flow";
import { GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import type { WalletClient } from "@common/clients/wallet-client";
import { AccountModel } from "@models/account/account-model";
import { QUERY_KEY } from "@query/query-keys";
import { encryptId } from "@utils/common";
import { CommonState, WalletState } from "@states/index";
import {
  EarnAddLiquidityConfirmModalProps,
  usePoolAddLiquidityConfirmModal,
} from "./use-pool-add-liquidity-confirm-modal";

const wallet = {
  account: { address: "g1first", chainId: "chain-a" },
  currentChainId: "chain-a",
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "SOCIAL_WALLET" } as WalletClient,
};
let balances: Record<string, string | null> = {};
let creationFee = "0";
const addLiquidity = jest.fn();
const createPool = jest.fn();
const removeReferrerFromLocalStorage = jest.fn();

jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ displayBalanceMap: {}, displayBalanceStringMap: balances, updateBalances: jest.fn() }),
}));
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ removeReferrerFromLocalStorage }) }));
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/earn/add", push }),
}));
jest.mock("@query/pools", () => ({ useGetPoolCreationFee: () => ({ data: creationFee, refetch: jest.fn() }) }));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-modal/PoolAddConfirmModal", () => ({
  __esModule: true,
  default: ({ confirm }: { confirm: () => void }) => <button onClick={confirm}>Confirm</button>,
}));

const input = (token: typeof GNOT_TOKEN, amount: string) => ({
  token,
  amount,
  balance: "10",
  usdValue: "-",
  changeAmount: jest.fn(),
  delegateButtonState: "DELEGATE",
  delegateButtonText: "",
  isAvailableDelegate: true,
});
const props = {
  tokenA: GNOT_TOKEN,
  tokenB: GNS_TOKEN,
  tokenAAmountInput: input(GNOT_TOKEN, "2"),
  tokenBAmountInput: input(GNS_TOKEN, "3"),
  selectPool: {
    currentPrice: 1, compareToken: GNOT_TOKEN, selectedFullRange: true, depositRatio: 50,
    depositAvailability: { base: true, quote: true }, startTick: 0,
    tickSpacing: 60, minPrice: null, maxPrice: null, isCreate: false, poolPath: "pool",
  },
  slippage: 0.5,
  swapFeeTier: "FEE_3000",
  addLiquidity,
  createPool,
} as unknown as EarnAddLiquidityConfirmModalProps;

function openConfirmation(confirmationProps = props) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const poolKey = [QUERY_KEY.poolFromDb, encryptId("pool")];
  const liquidityKey = [QUERY_KEY.poolLiquidity, "pool", "chain-a"];
  const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, "pool", "chain-a"];
  const pool = { price: 1, currentTick: 0 };
  client.setQueryDefaults(poolKey, { queryFn: async () => pool });
  client.setQueryDefaults(liquidityKey, { queryFn: async () => 1000n });
  client.setQueryDefaults(sqrtPriceKey, { queryFn: async () => 1n });
  client.setQueryData(poolKey, pool);
  client.setQueryData(liquidityKey, 1000n);
  client.setQueryData(sqrtPriceKey, 1n);
  const store = createStore();
  store.set(WalletState.account, wallet.account as AccountModel);
  store.set(WalletState.client, wallet.walletClient);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <Provider store={store}>{children}</Provider>
    </QueryClientProvider>
  );
  const hook = renderHook(() => usePoolAddLiquidityConfirmModal(confirmationProps), { wrapper });
  act(() => hook.result.current.openAddPositionModal());
  return { client, store, hook, wrapper };
}

beforeEach(() => {
  resetTxFlowMocks();
  wallet.account = { address: "g1first", chainId: "chain-a" };
  wallet.currentChainId = "chain-a";
  wallet.isSwitchNetwork = false;
  balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
  creationFee = "0";
  addLiquidity.mockReset().mockResolvedValue(null);
  createPool.mockReset().mockResolvedValue(null);
  removeReferrerFromLocalStorage.mockReset();
});

function openFeedbackForm() {
  const { store } = openConfirmation();
  render(
    <Providers store={store}>
      <ModalContainer />
    </Providers>,
  );
}

describe("pool confirmation result feedback", () => {
  it("clears the referrer on success and goes back to earn on close", async () => {
    addLiquidity.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
    openFeedbackForm();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
    expect(removeReferrerFromLocalStorage).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    closeResult();
    expect(push).toHaveBeenCalledWith("/earn");
  });

  it.each(["null", "throw", "missing hash"])(
    "shows an error and keeps the add liquidity form on close (%s)",
    async response => {
      if (response === "missing hash") addLiquidity.mockResolvedValueOnce({ code: 0 });
      if (response === "throw") addLiquidity.mockRejectedValueOnce(new Error("Wallet unavailable"));
      openFeedbackForm();
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
      expect(removeReferrerFromLocalStorage).not.toHaveBeenCalled();
      closeResultAndExpectToStay("Confirm", true);
    },
  );

  it("skips the pending modal during social-wallet submission and shows the rejection", async () => {
    let rejectApproval!: (response: { code: number }) => void;
    addLiquidity.mockReturnValueOnce(
      new Promise(resolve => {
        rejectApproval = resolve;
      }),
    );
    openFeedbackForm();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(addLiquidity).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Modal:confirm.general.loading.title")).not.toBeInTheDocument();
    rejectApproval({ code: 4000 });
    expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  });
});

describe("pool confirmation wallet identity", () => {
  it.each(["account", "chain"])("rechecks a saved confirmation when the %s changes", async identity => {
    const { client, store, hook, wrapper } = openConfirmation();
    const modal = store.get(CommonState.modalContent);
    const rendered = render(modal, { wrapper });

    balances = { [GNOT_TOKEN.priceID]: null, [GNS_TOKEN.priceID]: null };
    hook.rerender();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).not.toHaveBeenCalled();

    wallet.account =
      identity === "account" ? { address: "g1second", chainId: "chain-a" } : { address: "g1first", chainId: "chain-b" };
    wallet.currentChainId = wallet.account.chainId;
    act(() => store.set(WalletState.account, wallet.account as AccountModel));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).not.toHaveBeenCalled();
    balances = { [GNOT_TOKEN.priceID]: null, [GNS_TOKEN.priceID]: null };
    hook.rerender();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).not.toHaveBeenCalled();

    balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
    hook.rerender();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).not.toHaveBeenCalled();

    if (identity === "chain") {
      const nextLiquidityKey = [QUERY_KEY.poolLiquidity, "pool", "chain-b"];
      const nextSqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, "pool", "chain-b"];
      client.setQueryDefaults(nextLiquidityKey, { queryFn: async () => 1000n });
      client.setQueryDefaults(nextSqrtPriceKey, { queryFn: async () => 1n });
      client.setQueryData(nextLiquidityKey, 1000n);
      client.setQueryData(nextSqrtPriceKey, 1n);
    }

    act(() => hook.result.current.openAddPositionModal());
    const currentModal = store.get(CommonState.modalContent);
    rendered.unmount();
    render(currentModal, { wrapper });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).toHaveBeenCalledTimes(1);
  });

  it.each([
    { minPrice: NaN, maxPrice: 2, tickSpacing: 60 },
    { minPrice: 1, maxPrice: 2, tickSpacing: 0 },
  ])("does not submit a position with an invalid price range or tick spacing: %j", async range => {
    const { store, wrapper } = openConfirmation({
      ...props,
      selectPool: { ...props.selectPool, ...range, selectedFullRange: false },
    });
    render(store.get(CommonState.modalContent), { wrapper });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(addLiquidity).not.toHaveBeenCalled();
  });

  it("submits the exact large deposit amount without converting it to a number", async () => {
    const amount = "9007199254.740993";
    balances = { [GNOT_TOKEN.priceID]: "9007199255", [GNS_TOKEN.priceID]: "10" };
    const { store, wrapper } = openConfirmation({
      ...props,
      tokenAAmountInput: input(GNOT_TOKEN, amount),
    });
    render(store.get(CommonState.modalContent), { wrapper });

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(addLiquidity).toHaveBeenCalledTimes(1));
    expect(addLiquidity).toHaveBeenCalledWith(expect.objectContaining({ tokenAAmount: amount }));
  });

  it("checks the latest creation fee together with the GNS deposit", async () => {
    creationFee = "8000000";
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(WalletState.account, wallet.account as AccountModel);
    store.set(WalletState.client, wallet.walletClient);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>
        <Provider store={store}>{children}</Provider>
      </QueryClientProvider>
    );
    const creationProps = { ...props, selectPool: { ...props.selectPool, isCreate: true } };
    const hook = renderHook(() => usePoolAddLiquidityConfirmModal(creationProps), { wrapper });
    act(() => hook.result.current.openAddPositionModal());
    render(store.get(CommonState.modalContent), { wrapper });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(createPool).not.toHaveBeenCalled();
    creationFee = "7000000";
    hook.rerender();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(createPool).toHaveBeenCalledTimes(1);
  });
});

describe("pool confirmation token restrictions", () => {
  const xgns = { ...GNS_TOKEN, path: "gno.land/r/gnoswap/gov/xgns.xGNS", symbol: "xGNS", displaySymbol: "xGNS", tradable: false };
  const nonTradable = { ...GNS_TOKEN, path: "gno.land/r/test/ntd", tradable: false };

  it("opens a confirmation for a tradable token in the same ready pool", () => {
    const tradable = { ...GNS_TOKEN, tradable: true };
    const { store } = openConfirmation({ ...props, tokenB: tradable, tokenBAmountInput: input(tradable, "3") });
    render(
      <Providers store={store}>
        <ModalContainer />
      </Providers>,
    );

    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });

  it.each([
    ["xGNS", xgns],
    ["a non-tradable token", nonTradable],
  ])("never opens a confirmation for %s", (_label, restricted) => {
    const { store } = openConfirmation({ ...props, tokenB: restricted, tokenBAmountInput: input(restricted, "3") });

    expect(store.get(CommonState.modalContent)).toBeFalsy();
  });
});
