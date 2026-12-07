import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import ModalContainer from "@containers/modal-container/ModalContainer";
import { closeResultAndExpectToStay, Providers, resetTxFlowMocks } from "@test/tx-flow";
import type { WalletClient } from "@common/clients/wallet-client";
import { GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import { AccountModel } from "@models/account/account-model";
import { QUERY_KEY } from "@query/query-keys";
import { encryptId } from "@utils/common";
import { CommonState, WalletState } from "@states/index";
import { IncreasePositionModal, useIncreasePositionModal } from "./use-increase-position-modal";

const wallet = {
  account: { address: "g1first", chainId: "chain-a" },
  currentChainId: "chain-a",
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "SOCIAL_WALLET" } as WalletClient,
};
let balances: Record<string, string | null> = {};
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());

const back = jest.fn();
const increaseLiquidity = jest.fn();

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [GNOT_TOKEN, GNS_TOKEN],
    isFetched: true,
    updateBalances: jest.fn(),
    displayBalanceStringMap: balances,
  }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { increaseLiquidity } }),
}));
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ back }) }));
jest.mock(
  "@layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer",
  () => ({
    __esModule: true,
    default: ({ confirm }: { confirm: () => void }) => <button onClick={confirm}>Confirm increase</button>,
  }),
);

const props = {
  selectedPosition: { id: 1, poolPath: "pool", pool: { tokenA: GNOT_TOKEN, tokenB: GNS_TOKEN } },
  tokenA: GNOT_TOKEN,
  tokenB: GNS_TOKEN,
  tokenAAmountInput: { token: GNOT_TOKEN, amount: "2", usdValue: "-" },
  tokenBAmountInput: { token: GNS_TOKEN, amount: "3", usdValue: "-" },
  quotedPoolState: { poolPath: "pool", price: 1, currentTick: 0, liquidity: 1000n, sqrtPriceX96: 1n },
  slippage: 0.5,
  swapFeeTier: "FEE_3000",
  minPriceStr: "0",
  maxPriceStr: "∞",
  isDepositTokenA: true,
  isDepositTokenB: true,
} as unknown as IncreasePositionModal;

function openConfirmation() {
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
  const hook = renderHook(() => useIncreasePositionModal(props), { wrapper });
  act(() => hook.result.current.openModal());
  return { client, store, hook, wrapper };
}

beforeEach(() => {
  resetTxFlowMocks();
  wallet.account = { address: "g1first", chainId: "chain-a" };
  wallet.currentChainId = "chain-a";
  balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
  increaseLiquidity.mockReset().mockResolvedValue(null);
  back.mockClear();
});

describe("increase position confirmation result feedback", () => {
  it.each([
    [{ code: 4000 }, "rejected"],
    [null, "failed"],
    ["throw", "failed"],
  ] as const)("keeps the form after closing increase result %j", async (response, title) => {
    if (response === "throw") increaseLiquidity.mockRejectedValueOnce(new Error("Wallet unavailable"));
    else increaseLiquidity.mockResolvedValueOnce(response);
    const { store } = openConfirmation();
    render(
      <Providers store={store}>
        <ModalContainer />
      </Providers>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
    expect(await screen.findByText(`Modal:confirm.general.${title}.title`)).toBeVisible();
    expect(increaseLiquidity).toHaveBeenCalledTimes(1);
    closeResultAndExpectToStay("Confirm increase", true, back);
  });
});

describe("increase position confirmation wallet identity", () => {
  it.each(["account", "chain"])(
    "rejects stale confirmation across a %s change and accepts a new one",
    async identity => {
      const { client, store, hook, wrapper } = openConfirmation();
      const rendered = render(store.get(CommonState.modalContent), { wrapper });

      balances = { [GNOT_TOKEN.priceID]: null, [GNS_TOKEN.priceID]: null };
      hook.rerender();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
      });
      expect(increaseLiquidity).not.toHaveBeenCalled();

      wallet.account =
        identity === "account"
          ? { address: "g1second", chainId: "chain-a" }
          : { address: "g1first", chainId: "chain-b" };
      wallet.currentChainId = wallet.account.chainId;
      act(() => store.set(WalletState.account, wallet.account as AccountModel));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
      });
      expect(increaseLiquidity).not.toHaveBeenCalled();
      balances = { [GNOT_TOKEN.priceID]: "10", [GNS_TOKEN.priceID]: "10" };
      hook.rerender();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
      });
      expect(increaseLiquidity).not.toHaveBeenCalled();

      if (identity === "chain") {
        const nextLiquidityKey = [QUERY_KEY.poolLiquidity, "pool", "chain-b"];
        const nextSqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, "pool", "chain-b"];
        client.setQueryDefaults(nextLiquidityKey, { queryFn: async () => 1000n });
        client.setQueryDefaults(nextSqrtPriceKey, { queryFn: async () => 1n });
        client.setQueryData(nextLiquidityKey, 1000n);
        client.setQueryData(nextSqrtPriceKey, 1n);
      }

      act(() => hook.result.current.openModal());
      rendered.unmount();
      render(store.get(CommonState.modalContent), { wrapper });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Confirm increase" }));
      });
      expect(increaseLiquidity).toHaveBeenCalledTimes(1);
    },
  );
});
