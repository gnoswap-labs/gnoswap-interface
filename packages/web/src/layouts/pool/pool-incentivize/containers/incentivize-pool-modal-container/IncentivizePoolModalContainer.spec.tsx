import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import type { WalletClient } from "@common/clients/wallet-client";
import { GNS_TOKEN } from "@common/values/token-constant";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { AccountModel } from "@models/account/account-model";
import { PoolModel } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import { EarnState, WalletState } from "@states/index";

import IncentivizePoolModalContainer from "./IncentivizePoolModalContainer";

const POOL_PATH = "gno.land/r/demo/foo:gno.land/r/demo/bar:3000";
const ATOM = { ...GNS_TOKEN, path: "gno.land/r/demo/atom", priceID: "gno.land/r/demo/atom", symbol: "ATOM" };

const getPoolStakingList = jest.fn();
const createExternalIncentive = jest.fn();
const enqueueEvent = jest.fn();

const wallet = {
  account: { address: "g1creator", chainId: "chain-a" },
  isSwitchNetwork: false,
  walletClient: { getWalletType: () => "ADENA" } as WalletClient,
};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolStakingList, createExternalIncentive } }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    broadcastSuccess: jest.fn(),
    broadcastError: jest.fn(),
    broadcastRejected: jest.fn(),
    broadcastLoading: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/pool/[pool-path]/incentivize", asPath: "", push: jest.fn() }),
}));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: () => ({ refetch: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [GNS_TOKEN],
    isFetched: true,
    updateBalances: jest.fn(),
    displayBalanceStringMap: { [GNS_TOKEN.priceID]: "1000", [ATOM.priceID]: "1000" },
  }),
}));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetIncentiveCreationDeposit: () => ({ data: "1000000000" }),
  useGetIncentivizePoolList: () => ({ refetch: jest.fn() }),
  useGetPoolList: () => ({ refetch: jest.fn() }),
  useRefetchGetPoolDetailByPath: () => ({ refetch: jest.fn() }),
}));
jest.mock("@query/pools/use-get-pool-staking-list-by-address", () => ({
  useGetPoolStakingListByAddress: () => ({ refetch: jest.fn() }),
}));
jest.mock("../../components/incentivize-pool-modal/IncentivizePoolModal", () => {
  // Stands in for the pool detail staking tooltip, which reads the same query.
  const PoolDetailRewards = () => {
    const { useGetPoolStakingListByPoolPath } = jest.requireActual("@query/pools");
    const { data = [] } = useGetPoolStakingListByPoolPath(POOL_PATH);
    return <span data-testid="pool-detail-rewards">{data.map((s: { symbol: string }) => s.symbol).join(",")}</span>;
  };
  const MockIncentivizePoolModal = ({ onSubmit }: { onSubmit: () => void }) => (
    <>
      <PoolDetailRewards />
      <button onClick={onSubmit}>Incentivize</button>
    </>
  );
  return { __esModule: true, default: MockIncentivizePoolModal };
});

describe("IncentivizePoolModalContainer", () => {
  beforeEach(() => jest.clearAllMocks());

  // GSW-2985: a newly created external reward was missing from the pool detail staking tooltip.
  it("refreshes the pool detail staking list once the incentive is indexed", async () => {
    let indexed = false;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });

    getPoolStakingList.mockImplementation(async () =>
      indexed ? [{ symbol: "GNS" }, { symbol: "ATOM" }] : [{ symbol: "GNS" }],
    );
    createExternalIncentive.mockResolvedValue({ code: 0, data: { hash: "tx" } });

    const store = createStore();
    store.set(WalletState.account, wallet.account as AccountModel);
    store.set(WalletState.client, wallet.walletClient);
    store.set(EarnState.pool, { poolPath: POOL_PATH } as PoolModel);
    store.set(EarnState.dataModal, { token: ATOM, amount: "100" } as TokenAmountInputModel);

    render(
      <QueryClientProvider client={client}>
        <Provider store={store}>
          <IncentivizePoolModalContainer poolPath={POOL_PATH} />
        </Provider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("pool-detail-rewards")).toHaveTextContent("GNS"));
    const otherPoolKey = [QUERY_KEY.poolStakingList, "gno.land/r/demo/other:3000"];
    client.setQueryData(otherPoolKey, []);

    fireEvent.click(screen.getByText("Incentivize"));
    await waitFor(() => expect(enqueueEvent).toHaveBeenCalledTimes(1));

    indexed = true;
    await act(async () => {
      await enqueueEvent.mock.calls[0][0].onEmit();
    });

    await waitFor(() => expect(screen.getByTestId("pool-detail-rewards")).toHaveTextContent("GNS,ATOM"));
    expect(client.getQueryState(otherPoolKey)?.isInvalidated).toBe(false);
    client.clear();
  });
});
