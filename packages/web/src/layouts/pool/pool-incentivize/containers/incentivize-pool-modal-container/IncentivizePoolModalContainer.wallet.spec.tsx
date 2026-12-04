import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNS_TOKEN } from "@common/values/token-constant";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { useIncentivizePoolModal } from "@hooks/pool/ui/use-incentivize-pool-modal";
import type { WalletClient } from "@common/clients/wallet-client";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { AccountModel } from "@models/account/account-model";
import { PoolModel } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { EarnState, WalletState } from "@states/index";
import { showTransactionApprovalModal } from "@utils/transaction-utils";
import IncentivizePoolModalContainer from "./IncentivizePoolModalContainer";

const push = jest.fn();

jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));
jest.mock("@containers/transaction-approval-modal-container/TransactionApprovalModalContainer", () => ({
  __esModule: true,
  default: ({ onReject }: { onReject: () => void }) => <button onClick={onReject}>Reject</button>,
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage: (_event: string, _status: string, _data: object, txHash?: string) => ({ txHash }) }),
}));

const wallet = {
  account: { address: "g1first", chainId: "chain-a" },
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "SOCIAL_WALLET" } as WalletClient,
};
let balances: Record<string, string | null> = {};
const createExternalIncentive = jest.fn();
const refetch = jest.fn();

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
  useGnoswapContext: () => ({ poolRepository: { createExternalIncentive } }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/earn/incentivize", push }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: () => ({ refetch }) }));
jest.mock("@query/pools", () => ({
  useGetIncentiveCreationDeposit: () => ({ data: 10 ** GNS_TOKEN.decimals }),
  useGetIncentivizePoolList: () => ({ refetch }),
  useGetPoolList: () => ({ refetch }),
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
    <Provider store={incentiveStore()}>
      <GnoswapThemeProvider>
        <IncentivePage />
        <ModalContainer />
      </GnoswapThemeProvider>
    </Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Incentivize" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm incentive" }));
}

beforeEach(() => push.mockClear());

it("shows the rejected result after social-wallet approval unmounts the form", async () => {
  createExternalIncentive.mockImplementationOnce(async () => {
    const approved = await showTransactionApprovalModal({
      chain_id: "test",
      account_number: "0",
      sequence: "0",
      fee: { gas: "1", amount: [] },
      msgs: [],
      memo: "",
    });
    return { code: approved ? 0 : ERROR_VALUE.TRANSACTION_REJECTED.status };
  });
  submitIncentive();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(screen.queryByRole("button", { name: "Confirm incentive", hidden: true })).not.toBeInTheDocument();
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
});

it("navigates after closing the successful result", async () => {
  createExternalIncentive.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitIncentive();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).toHaveBeenCalledWith("/earn");
});

it("restores the form after closing a repository error", async () => {
  createExternalIncentive.mockRejectedValueOnce(new Error("Wallet unavailable"));
  submitIncentive();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(screen.getByRole("button", { name: "Confirm incentive" })).toBeVisible();
  expect(push).not.toHaveBeenCalled();
});

it("shows the default error when the repository returns null", async () => {
  createExternalIncentive.mockResolvedValueOnce(null);
  submitIncentive();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
});
