import { Providers, push, enqueueEvent, closeResult, closeResultAndExpectToStay, resetTxFlowMocks } from "@test/tx-flow";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { GNS_TOKEN } from "@common/values/token-constant";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { useIncentivizePoolModal } from "@hooks/pool/ui/use-incentivize-pool-modal";
import type { WalletClient } from "@common/clients/wallet-client";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { AccountModel } from "@models/account/account-model";
import { initialPool, PoolModel } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import { EarnState, WalletState } from "@states/index";
import IncentivizePoolModalContainer from "./IncentivizePoolModalContainer";

jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);

const wallet = {
  account: { address: "g1first", chainId: "chain-a" },
  currentChainId: "chain-a",
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "SOCIAL_WALLET" } as WalletClient,
};
let balances: Record<string, string | null> = {};
const createExternalIncentive = jest.fn();
const refetch = jest.fn();
const getPositionsByAddress = jest.fn().mockResolvedValue({
  positions: [{ id: 1, lpTokenId: "1", poolPath: "pool" }],
  totalCount: 1,
});
const getPoolDetailByPoolPath = jest.fn().mockResolvedValue({ ...initialPool, poolPath: "pool", fee: "3000" });
let routePoolPath: string | null = null;

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [GNS_TOKEN],
    isFetched: true,
    updateBalances: jest.fn(),
    displayBalanceStringMap: balances,
  }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    poolRepository: { createExternalIncentive, getPoolDetailByPoolPath },
    positionRepository: { getPositionsByAddress },
  }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/earn/incentivize", push, getPoolPath: () => routePoolPath }),
}));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({ invalidateQueryKey: refetch }) }));
jest.mock("@query/pools", () => ({
  useGetIncentiveCreationDeposit: () => ({ data: 10 ** GNS_TOKEN.decimals }),
  useRefetchGetPoolDetailByPath: () => ({ refetch }),
}));
jest.mock("@query/pools/use-get-pool-staking-list-by-address", () => ({
  useGetPoolStakingListByAddress: () => ({ refetch }),
}));
jest.mock("../../components/incentivize-pool-modal/IncentivizePoolModal", () => ({
  __esModule: true,
  default: ({ disabled, onSubmit }: { disabled: boolean; onSubmit: () => void }) => (
    <button disabled={disabled} onClick={onSubmit}>
      Confirm incentive
    </button>
  ),
}));

describe("incentive confirmation wallet balance", () => {
  it("blocks an open confirmation when balances disappear or the account changes", () => {
    wallet.account = { address: "g1first", chainId: "chain-a" };
    balances = { [GNS_TOKEN.priceID]: "5" };
    createExternalIncentive.mockReset().mockResolvedValue(null);
    const store = incentiveStore();
    const view = () => (
      <Provider store={store}>
        <IncentivizePoolModalContainer />
      </Provider>
    );
    const rendered = render(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeEnabled();

    balances = { [GNS_TOKEN.priceID]: null };
    rendered.rerender(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeDisabled();
    balances = { [GNS_TOKEN.priceID]: "3.5" };
    rendered.rerender(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeDisabled();
    balances = { [GNS_TOKEN.priceID]: "5" };
    rendered.rerender(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeEnabled();

    wallet.account = { address: "g1second", chainId: "chain-a" };
    act(() => store.set(WalletState.account, wallet.account as AccountModel));
    fireEvent.click(screen.getByRole("button", { name: "Confirm incentive" }));
    expect(createExternalIncentive).not.toHaveBeenCalled();
    rendered.rerender(view());
    fireEvent.click(screen.getByRole("button", { name: "Confirm incentive" }));
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeDisabled();
    expect(createExternalIncentive).not.toHaveBeenCalled();
  });

  it("blocks an open confirmation if the selected pool or route changes", () => {
    wallet.account = { address: "g1first", chainId: "chain-a" };
    balances = { [GNS_TOKEN.priceID]: "5" };
    routePoolPath = null;
    createExternalIncentive.mockReset();
    const store = incentiveStore();
    const view = () => <Provider store={store}><IncentivizePoolModalContainer /></Provider>;
    const rendered = render(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeEnabled();
    act(() => store.set(EarnState.pool, { poolPath: "other" } as PoolModel));
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeDisabled();
    act(() => store.set(EarnState.pool, { poolPath: "pool" } as PoolModel));
    routePoolPath = "other";
    rendered.rerender(view());
    expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm incentive" }));
    expect(createExternalIncentive).not.toHaveBeenCalled();
    routePoolPath = null;
  });
});

function incentiveStore() {
  const store = createStore();
  store.set(WalletState.account, wallet.account as AccountModel);
  store.set(WalletState.client, wallet.walletClient);
  store.set(EarnState.pool, { poolPath: "pool" } as PoolModel);
  store.set(EarnState.dataModal, { token: GNS_TOKEN, amount: "3" } as TokenAmountInputModel);
  return store;
}

function IncentivePage() {
  const { openModal } = useIncentivizePoolModal();
  return <button onClick={openModal}>Incentivize</button>;
}

function submitIncentive() {
  balances = { [GNS_TOKEN.priceID]: "5" };
  render(
    <Providers store={incentiveStore()}>
      <IncentivePage />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Incentivize" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm incentive" }));
}

beforeEach(resetTxFlowMocks);

it("navigates after closing the successful result", async () => {
  createExternalIncentive.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitIncentive();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(push).not.toHaveBeenCalled();
  closeResult();
  expect(push).toHaveBeenCalledWith("/earn");
});

it("restores the form after closing a repository error", async () => {
  createExternalIncentive.mockRejectedValueOnce(new Error("Wallet unavailable"));
  submitIncentive();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("Confirm incentive", true);
});

it("does not fetch position details on mount and invalidates the submitted chain's positions on emit", async () => {
  wallet.account = { address: "g1first", chainId: "chain-a" };
  wallet.currentChainId = "chain-a";
  getPositionsByAddress.mockClear();
  getPoolDetailByPoolPath.mockClear();
  refetch.mockClear();
  createExternalIncentive.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitIncentive();
  await screen.findByText("Modal:confirm.general.submitted.title");
  expect(getPositionsByAddress).not.toHaveBeenCalled();
  expect(getPoolDetailByPoolPath).not.toHaveBeenCalled();

  await act(async () => { await enqueueEvent.mock.calls[0][0].onEmit(); });
  expect(refetch).toHaveBeenCalledWith("AddIncentive", [
    [QUERY_KEY.pools],
    [QUERY_KEY.positions, "chain-a", "g1first"],
  ]);
});
