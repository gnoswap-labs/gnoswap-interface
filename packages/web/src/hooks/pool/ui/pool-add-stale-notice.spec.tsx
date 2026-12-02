import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { Provider, useAtomValue } from "jotai";
import React, { useState } from "react";
import { I18nextProvider, initReactI18next } from "react-i18next";

import modalEn from "../../../../public/locales/en/Modal.json";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import type { SelectPool } from "@hooks/pool/data/use-select-pool";
import type { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { initialDetailPool } from "@models/pool/pool-detail-model";
import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { QUERY_KEY } from "@query/query-keys";
import { CommonState } from "@states/index";
import { encryptId } from "@utils/common";
import { usePoolAddLiquidityConfirmModal } from "./use-pool-add-liquidity-confirm-modal";

const mockAddLiquidity = jest.fn();
const mockCreatePool = jest.fn();
const mockRefetchCreationFee = jest.fn();

jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-invalidate-queries", () => ({
  useInvalidateQueries: () => ({ invalidateQueryKey: jest.fn() }),
}));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ removeReferrerFromLocalStorage: jest.fn() }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "g1test" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/earn/add", push: jest.fn() }),
}));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ displayBalanceStringMap: {}, updateBalances: jest.fn() }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: null, currentChainId: "test" }),
}));
jest.mock("@query/pools", () => ({
  useGetPoolCreationFee: () => ({ data: 0n, refetch: mockRefetchCreationFee }),
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-amount-info/PoolAddConfirmAmountInfo", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-price-range-info/PoolAddConfirmPriceRangeInfo", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-fee-info/PoolAddConfirmFeeInfo", () => ({
  __esModule: true,
  default: () => null,
}));

const tokenA: TokenModel = {
  path: "gno.land/r/test/token_a",
  type: "GRC20",
  chainId: "test",
  name: "Token A",
  symbol: "A",
  displaySymbol: "A",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: "token_a",
};
const tokenB: TokenModel = { ...tokenA, path: "gno.land/r/test/token_b", symbol: "B", displaySymbol: "B" };
const poolPath = `${tokenA.path}:${tokenB.path}:3000`;
const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, poolPath, "test"];
const Q96 = 2n ** 96n;
const selectPool = {
  poolPath,
  isCreate: false,
  currentPrice: 1,
  compareToken: tokenA,
  depositRatio: 50,
  depositAvailability: { base: true, quote: true },
  minPrice: 0.5,
  maxPrice: 2,
  tickSpacing: 60,
  selectedFullRange: false,
  feeTier: "FEE_3000",
  feeBoost: null,
} as SelectPool;

function amountInput(token: TokenModel): TokenAmountInputModel {
  return {
    token,
    amount: "1",
    balance: "100",
    usdValue: "-",
    changeAmount: jest.fn(),
    delegateButtonState: "DELEGATE",
    delegateButtonText: "Delegate",
    isAvailableDelegate: true,
  };
}

const tokenAAmountInput = amountInput(tokenA);
const tokenBAmountInput = amountInput(tokenB);

function ModalHost() {
  const opened = useAtomValue(CommonState.openedModal);
  const modal = useAtomValue(CommonState.modalContent);
  const transactionOpened = useAtomValue(CommonState.openedTransactionModal);
  const transaction = useAtomValue(CommonState.transactionModalContent);
  return (
    <>
      {opened && modal}
      {transactionOpened && transaction}
    </>
  );
}

function OtherTransactionOwner() {
  useTransactionConfirmModal();
  return null;
}

function App() {
  const [otherOwnerMounted, setOtherOwnerMounted] = useState(true);
  const { openAddPositionModal } = usePoolAddLiquidityConfirmModal({
    tokenA,
    tokenB,
    tokenAAmountInput,
    tokenBAmountInput,
    selectPool,
    slippage: 0.5,
    swapFeeTier: "FEE_3000",
    createPool: mockCreatePool,
    addLiquidity: mockAddLiquidity,
  });
  return (
    <>
      <button onClick={openAddPositionModal}>Open supply</button>
      <button onClick={() => setOtherOwnerMounted(false)}>Unmount other transaction owner</button>
      {otherOwnerMounted && <OtherTransactionOwner />}
      <ModalHost />
    </>
  );
}

it.each([false, true])("shows a stale-quote explanation even with a cached locale missing the new keys: %s", async missingKeys => {
  jest.clearAllMocks();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const poolKey = [QUERY_KEY.poolFromDb, encryptId(poolPath)];
  const liquidityKey = [QUERY_KEY.poolLiquidity, poolPath, "test"];
  const pool = { ...initialDetailPool, tokenA, tokenB, price: 1, currentTick: 0 };
  client.setQueryDefaults(poolKey, { queryFn: async () => pool });
  client.setQueryDefaults(liquidityKey, { queryFn: async () => 1000n });
  client.setQueryDefaults(sqrtPriceKey, { queryFn: async () => 2n * Q96 });
  client.setQueryData(poolKey, pool);
  client.setQueryData(liquidityKey, 1000n);
  client.setQueryData(sqrtPriceKey, Q96);
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng: "en",
    fallbackLng: "en",
    resources: {
      en: {
        Modal: missingKeys ? {} : modalEn,
        common: { action: { close: "Close" } },
        AddPosition: { confirmAddModal: { title: "Supply" } },
      },
    },
    interpolation: { escapeValue: false },
  });

  const view = render(
    <QueryClientProvider client={client}>
      <Provider>
        <I18nextProvider i18n={i18n}>
          <GnoswapThemeProvider>
            <App />
          </GnoswapThemeProvider>
        </I18nextProvider>
      </Provider>
    </QueryClientProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Open supply" }));
  expect(screen.getByRole("button", { name: "Supply" })).toBeInTheDocument();
  act(() => client.setQueryData(sqrtPriceKey, 2n * Q96));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Supply" })); });

  expect(mockAddLiquidity).not.toHaveBeenCalled();
  expect(mockCreatePool).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Supply" })).not.toBeInTheDocument();
  expect(screen.getByText("Pool Data Changed")).toBeInTheDocument();
  expect(screen.getByText(/needs to be refreshed\. No transaction was submitted\./)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Unmount other transaction owner" }));
  expect(screen.getByText(/No transaction was submitted/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText(/No transaction was submitted/)).not.toBeInTheDocument();
  view.unmount();
  client.clear();
});
