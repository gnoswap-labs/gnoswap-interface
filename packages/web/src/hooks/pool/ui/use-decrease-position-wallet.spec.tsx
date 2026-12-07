import { act, render, renderHook, screen } from "@testing-library/react";
import { createStore, useAtomValue } from "jotai";
import React from "react";

import type { WalletType } from "@app-types/wallet.types";
import type { WalletClient } from "@common/clients/wallet-client";
import { GNS_TOKEN, GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { closeResult, closeResultAndExpectToStay, getMessage, Providers, resetTxFlowMocks } from "@test/tx-flow";
import type { AccountModel } from "@models/account/account-model";
import { CommonState, WalletState } from "@states/index";

import { DecreasePositionModal, useDecreasePositionModal } from "./use-decrease-position-modal";

const mockDecreaseLiquidity = jest.fn();
const mockGetPoolSqrtPriceX96 = jest.fn();
const back = jest.fn();
// Above the position range (ticks 0 to 60), so the position holds only tokenB.
const SQRT_PRICE_ABOVE_RANGE = 2n ** 97n;
beforeEach(() => {
  resetTxFlowMocks();
  mockDecreaseLiquidity.mockReset().mockResolvedValue(null);
  mockGetPoolSqrtPriceX96.mockReset().mockResolvedValue(SQRT_PRICE_ABOVE_RANGE);
  back.mockReset();
});

jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    account: useAtomValue(WalletState.account),
    walletClient: useAtomValue(WalletState.client),
    currentChainId: "dev",
    availNetwork: true,
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateBalances: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { decreaseLiquidity: mockDecreaseLiquidity },
    poolRepository: { getPoolSqrtPriceX96: mockGetPoolSqrtPriceX96 },
  }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ back }) }));
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock(
  "@layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer",
  () => ({
    __esModule: true,
    default: () => <button>Confirm decrease</button>,
  }),
);

function setup(walletType: WalletType = "SOCIAL_WALLET") {
  const store = createStore();
  store.set(WalletState.account, { address: "g1first", chainId: "dev" } as AccountModel);
  store.set(WalletState.client, { getWalletType: () => walletType } as WalletClient);
  const props = {
    positionId: "1",
    tokenA: GNOT_TOKEN,
    tokenB: GNS_TOKEN,
    slippage: 1,
    swapFeeTier: "FEE_3000",
    calculatedLiquidity: "1000000",
    pooledTokenInfos: { poolAmountA: "0", poolAmountB: "0.003004", tickLower: 0, tickUpper: 60 },
  } as DecreasePositionModal;
  const wrapper = ({ children }: React.PropsWithChildren) => <Providers store={store}>{children}</Providers>;
  const { result } = renderHook(() => useDecreasePositionModal(props), { wrapper });
  render(<ModalContainer />, { wrapper });
  return { store, result };
}

it("rejects a decrease confirmation after an account switch and submits a reopened one with the current caller", async () => {
  const { store, result } = setup();
  act(() => result.current.openModal());
  const oldModal = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;

  act(() => store.set(WalletState.account, { address: "g1second", chainId: "dev" } as AccountModel));
  await act(async () => {
    await oldModal.props.confirm();
  });
  expect(mockDecreaseLiquidity).not.toHaveBeenCalled();

  act(() => result.current.openModal());
  const newModal = store.get(CommonState.modalContent) as typeof oldModal;
  await act(async () => {
    await newModal.props.confirm();
  });
  expect(mockDecreaseLiquidity).toHaveBeenCalledWith(expect.objectContaining({ caller: "g1second" }));
});

it.each(["null", "throw"])("shows an error and keeps the decrease form on close (%s)", async response => {
  if (response === "throw") mockDecreaseLiquidity.mockRejectedValueOnce(new Error("Wallet unavailable"));
  const { store, result } = setup();
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;
  await act(async () => {
    await form.props.confirm();
  });
  expect(screen.getByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("Confirm decrease", true, back);
});

it("shows an error without sending when the pool price cannot be read", async () => {
  mockGetPoolSqrtPriceX96.mockRejectedValueOnce(new Error("RPC unavailable"));
  const { store, result } = setup();
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;
  await act(async () => {
    await form.props.confirm();
  });
  expect(mockDecreaseLiquidity).not.toHaveBeenCalled();
  expect(screen.getByText("Modal:confirm.general.failed.title")).toBeVisible();
});

it("sends the exact raw amounts at the on-chain price and shows received symbols, then goes back on close", async () => {
  mockDecreaseLiquidity.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  const { store, result } = setup("ADENA");
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;
  await act(async () => {
    await form.props.confirm();
  });
  const message = {
    tokenASymbol: WUGNOT_TOKEN.symbol,
    tokenBSymbol: GNS_TOKEN.symbol,
    tokenAAmount: "0",
    tokenBAmount: "0.003004",
  };
  // 1,000,000 liquidity over ticks 0 to 60 is 3004.35 raw tokenB, rounded down like the contract.
  expect(mockDecreaseLiquidity).toHaveBeenCalledWith(
    expect.objectContaining({ tokenAAmountRaw: "0", tokenBAmountRaw: "3004" }),
  );
  expect(getMessage).toHaveBeenCalledWith("REMOVE", "pending", message);
  expect(getMessage).toHaveBeenCalledWith("REMOVE", "success", message, "hash");
  expect(screen.getByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(back).not.toHaveBeenCalled();
  closeResult();
  expect(back).toHaveBeenCalledTimes(1);
});

function delayPoolPrice() {
  let resolve!: (price: bigint) => void;
  let reject!: (error: Error) => void;
  const price = new Promise<bigint>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  mockGetPoolSqrtPriceX96.mockReturnValue(price);
  return { resolve, reject };
}

it.each(
  ["close", "replace", "switch account"].flatMap(change => ["resolve", "reject"].map(outcome => [change, outcome])),
)("drops the confirmation on %s while the pool price is pending (%s)", async (change, outcome) => {
  const price = delayPoolPrice();
  const { store, result } = setup("ADENA");
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;
  const submission = form.props.confirm();
  expect(mockGetPoolSqrtPriceX96).toHaveBeenCalledTimes(1);
  act(() => {
    if (change === "close") store.set(CommonState.openedModal, false);
    if (change === "replace") result.current.openModal();
    if (change === "switch account") store.set(WalletState.account, { address: "g1second", chainId: "dev" } as AccountModel);
  });
  await act(async () => {
    if (outcome === "resolve") price.resolve(SQRT_PRICE_ABOVE_RANGE);
    else price.reject(new Error("RPC unavailable"));
    await submission;
  });
  expect(mockDecreaseLiquidity).not.toHaveBeenCalled();
  expect(getMessage).not.toHaveBeenCalled();
  expect(screen.queryByText("Modal:confirm.general.failed.title")).not.toBeInTheDocument();
});

it("sends once when confirmed twice while the pool price is pending", async () => {
  const price = delayPoolPrice();
  const { store, result } = setup();
  act(() => result.current.openModal());
  const form = store.get(CommonState.modalContent) as React.ReactElement<{ confirm: () => Promise<void> }>;
  await act(async () => {
    const first = form.props.confirm();
    const second = form.props.confirm();
    price.resolve(SQRT_PRICE_ABOVE_RANGE);
    await Promise.all([first, second]);
  });
  expect(mockDecreaseLiquidity).toHaveBeenCalledTimes(1);
});
