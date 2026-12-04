import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { GNS_TOKEN } from "@common/values/token-constant";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import type { WalletClient } from "@common/clients/wallet-client";
import { AccountModel } from "@models/account/account-model";
import { PoolModel } from "@models/pool/pool-model";
import { EarnState, WalletState } from "@states/index";
import IncentivizePoolModalContainer from "./IncentivizePoolModalContainer";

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
  useTokenData: () => ({ tokens: [GNS_TOKEN], isFetched: true, updateBalances: jest.fn(), displayBalanceStringMap: balances }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { createExternalIncentive } }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ broadcastLoading: jest.fn(), broadcastRejected: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ pathname: "/earn", push: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({ useTransactionConfirmModal: () => ({ openModal: jest.fn() }) }));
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
    <button disabled={disabled} onClick={onSubmit}>Confirm incentive</button>
  ),
}));

describe("incentive confirmation wallet balance", () => {
  it("blocks an open confirmation when balances disappear or the account changes", () => {
    wallet.account = { address: "g1first", chainId: "chain-a" };
    balances = { [GNS_TOKEN.priceID]: "5" };
    createExternalIncentive.mockReset().mockResolvedValue(null);
    const queryClient = new QueryClient();
    const store = createStore();
    store.set(WalletState.account, wallet.account as AccountModel);
    store.set(WalletState.client, wallet.walletClient);
    store.set(EarnState.pool, { poolPath: "pool" } as PoolModel);
    store.set(EarnState.dataModal, { token: GNS_TOKEN, amount: "3" } as TokenAmountInputModel);
    const view = () => (
      <QueryClientProvider client={queryClient}><Provider store={store}><IncentivizePoolModalContainer /></Provider></QueryClientProvider>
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
