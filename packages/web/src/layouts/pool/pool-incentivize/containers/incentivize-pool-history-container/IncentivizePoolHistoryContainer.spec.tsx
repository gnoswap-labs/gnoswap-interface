import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import { SendTransactionResponse, WalletResponse } from "@common/clients/wallet-client/protocols";
import { TransactionEventStore } from "@common/modules/event-store/transaction-event-store";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useSnackbar } from "@hooks/common/use-snackbar";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolStakingModel } from "@models/pool/pool-staking";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { useGetTokenBalancesFromChain } from "@query/address";
import { useEmitTransactionEvents } from "@query/common/use-emit-transaction-events";
import { useGetPoolStakingListByPoolPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { useGetGrc20Balances } from "@query/token/use-get-grc20-balances";
import { CommonState } from "@states/index";

import IncentivizePoolHistoryContainer from "./IncentivizePoolHistoryContainer";

jest.mock("react-i18next", () => {
  const t = (key: string, values?: { tokenAAmount?: string }) =>
    key === "Modal:connectWallet.tryAgain" ? "Try Again" : values?.tokenAAmount ? `${key}|${values.tokenAAmount}` : key;
  return {
    useTranslation: () => ({ t }),
    Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
  };
});
jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: jest.fn() }));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: jest.fn() }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: jest.fn() }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ push: jest.fn() }) }));
jest.mock("@hooks/swap/data/use-wrap", () => ({ useWrap: () => ({ unwrapAll: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ gnot: undefined, wugnotPath: "wugnot", getGnotPath: (token: unknown) => token }),
}));
jest.mock("@query/common", () => ({ useGetNotifications: () => ({ refetch: jest.fn() }) }));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetPoolDetailByPath: () => ({ data: undefined }),
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
jest.mock("@components/common/double-logo/DoubleLogo", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/missing-logo/MissingLogo", () => ({ __esModule: true, default: () => null }));

/**
 * Renders the real history list on top of the real transaction event store, the real emit poller and the real
 * query hooks. Only the wallet's answer, the API/RPC repositories and the chain's `/tx` lookup are faked, and
 * that fake server is mutable so a test decides when the transaction confirms and when the indexer catches up.
 */
type Incentive = PoolStakingModel & { depositGnsAmount: string };
type TxStatus = "SUCCESS" | "FAILED";
type WalletResult = WalletResponse<SendTransactionResponse<string[] | null>>;

const ADDRESS = "g1provider";
const CHAIN_ID = "chain-a";
const POOL_A = "gno.land/r/gnoswap/gns:gno.land/r/demo/usdc:3000";
const POOL_B = "gno.land/r/gnoswap/gns:gno.land/r/demo/baz:3000";
const TX_HEIGHT = 100;
const REMOVE_TX = "removeTxHash";
const COLLECT_TX = "collectTxHash";
const FAILED_TX = "failedTxHash";
const CLAIMABLE_LABEL = "IncentivizePool:incentiPool.history.label.claimableUnvestedAmount";
const REMAINING_LABEL = "IncentivizePool:incentiPool.history.label.remainingAmount";

const usdc: TokenModel = {
  path: "gno.land/r/demo/usdc",
  type: "GRC20",
  chainId: "gnoland",
  name: "USD Coin",
  symbol: "USDC",
  displaySymbol: "USDC",
  decimals: 6,
  logoURI: "",
  createdAt: "2024-01-24T15:12:21Z",
  priceID: "gno.land/r/demo/usdc",
};

const makeIncentive = (overrides: Partial<Incentive> = {}): Incentive => ({
  incentiveId: "7",
  incentiveType: "EXTERNAL",
  tier: "1",
  poolPath: POOL_A,
  rewardToken: usdc,
  incentivizedAmount: "100000000",
  remainingAmount: "40000000",
  startTimestamp: "2021-01-01T00:00:00Z",
  endTimestamp: "2021-02-01T00:00:00Z",
  unvestedAmount: "5000000",
  claimableUnvestedAmount: "5000000",
  isRefunded: "N",
  createdBlockHeight: "10",
  depositGnsAmount: "1000000000",
  ...overrides,
});

const INCENTIVE_A = makeIncentive({ incentiveId: "7", poolPath: POOL_A, startTimestamp: "2021-01-01T00:00:00Z" });
const INCENTIVE_B = makeIncentive({ incentiveId: "9", poolPath: POOL_B, startTimestamp: "2021-02-01T00:00:00Z" });
/** What the indexer reports for incentive A once its removal is indexed. */
const RECOVERED_A: Incentive = {
  ...INCENTIVE_A,
  isRefunded: "Y",
  remainingAmount: "0",
  claimableUnvestedAmount: "0",
};

const walletResponse = (code: number, type: string, hash: string): WalletResult => ({
  code,
  status: code === 0 ? "success" : "failure",
  type,
  message: "",
  data: { hash, height: hash ? String(TX_HEIGHT) : "", data: null },
});
const accepted = (hash: string) => walletResponse(0, "TRANSACTION_SUCCESS", hash);
const rejectedByWallet = walletResponse(4000, "TRANSACTION_REJECTED", "");
const failedOnChain = walletResponse(4001, "TRANSACTION_FAILED", FAILED_TX);

const world: {
  incentives: Incentive[];
  grc20Amount: string;
  gnotAmount: number;
  syncHeight: number;
  txStatus: Record<string, TxStatus>;
} = { incentives: [], grc20Amount: "", gnotAmount: 0, syncHeight: 0, txStatus: {} };

const poolRepository = {
  getPoolStakingListByAddress: jest.fn(),
  getPoolStakingList: jest.fn(),
  removeExternalIncentive: jest.fn(),
  collectExternalIncentivePenalty: jest.fn(),
};
const tokenRepository = { getGrc20BalancesByAddress: jest.fn(), getGrc20BalanceReceiptByAddress: jest.fn() };
const accountRepository = { getBalanceByKey: jest.fn() };
const statusRepository = { getSyncInfo: jest.fn() };

let queryClient: QueryClient;
let store = createStore();
let eventStore: TransactionEventStore;
let enqueue: jest.Mock;

/** The chain's `/tx` lookup: a hash without a status is still pending. */
const findTransaction = async (path: string) => {
  const status = world.txStatus[path.replace("/tx?hash=0x", "")];
  if (!status) {
    return { data: { error: { message: "Could not find tx result" } } };
  }
  return {
    data: {
      result: {
        height: String(TX_HEIGHT),
        tx_result: { ResponseBase: status === "FAILED" ? { Error: { message: "failed" } } : {} },
      },
    },
  };
};

beforeEach(() => {
  jest.useFakeTimers();
  world.incentives = [];
  world.grc20Amount = "1000000";
  world.gnotAmount = 5_000_000;
  world.syncHeight = 0;
  world.txStatus = {};

  poolRepository.getPoolStakingListByAddress
    .mockReset()
    .mockImplementation(async () => world.incentives.map(item => ({ ...item })));
  poolRepository.getPoolStakingList
    .mockReset()
    .mockImplementation(async (encodedPoolPath: string) =>
      world.incentives.filter(item => encodeURIComponent(item.poolPath) === encodedPoolPath).map(item => ({ ...item })),
    );
  poolRepository.removeExternalIncentive.mockReset();
  poolRepository.collectExternalIncentivePenalty.mockReset();
  tokenRepository.getGrc20BalancesByAddress
    .mockReset()
    .mockImplementation(async () => ({ message: "Success", data: [{ path: usdc.path, amount: world.grc20Amount }] }));
  tokenRepository.getGrc20BalanceReceiptByAddress
    .mockReset()
    .mockResolvedValue({ message: "Success", data: [], accountBalanceApplied: true, balanceChanges: [] });
  accountRepository.getBalanceByKey.mockReset().mockImplementation(async () => world.gnotAmount);
  statusRepository.getSyncInfo.mockReset().mockImplementation(async () => ({ height: world.syncHeight }));

  eventStore = new TransactionEventStore({ get: findTransaction });
  enqueue = jest.fn();
  store = createStore();
  // The app's QueryClient defaults (see pages/_app.tsx), plus a cache that outlives its observers.
  queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        cacheTime: Infinity,
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  (useSnackbar as jest.Mock).mockReturnValue({
    enqueue,
    change: jest.fn(),
    dequeue: jest.fn(),
    clear: jest.fn(),
    hasBadgeSnackbar: false,
  });
  (useWallet as jest.Mock).mockReturnValue({
    account: { address: ADDRESS },
    walletClient: { getWalletType: () => "ADENA" },
    currentChainId: CHAIN_ID,
  });
  (useGnoswapContext as jest.Mock).mockReturnValue({
    poolRepository,
    tokenRepository,
    accountRepository,
    statusRepository,
    eventStore,
  });
});

afterEach(() => {
  queryClient.clear();
  jest.useRealTimers();
});

/** Drives the production poller once: it confirms pending transactions, then emits those the indexer has reached. */
const eventPoller: { refetch: () => Promise<unknown> } = { refetch: async () => undefined };

const EventPoller = () => {
  const { refetch } = useEmitTransactionEvents({ refetchInterval: false });
  React.useEffect(() => {
    eventPoller.refetch = refetch;
  }, [refetch]);
  return null;
};

async function tick(syncHeight: number) {
  world.syncHeight = syncHeight;
  await act(async () => {
    await eventPoller.refetch();
  });
}

const BalanceProbe = () => {
  const grc20 = useGetGrc20Balances(ADDRESS, { refetchInterval: false });
  const gnot = useGetTokenBalancesFromChain(CHAIN_ID, ADDRESS, "ugnot");
  return (
    <>
      <span data-testid="grc20-balance">{grc20.data?.data[0]?.amount}</span>
      <span data-testid="gnot-balance">{gnot.data}</span>
    </>
  );
};

/** A consumer of the pool-wide staking list, such as the incentive tooltip on the pool page. */
const PoolHistoryProbe = ({ poolPath, testId }: { poolPath: string; testId: string }) => {
  const { data } = useGetPoolStakingListByPoolPath(poolPath);
  return (
    <span data-testid={testId}>
      {data?.map(item => `${item.incentiveId}:${item.isRefunded}:${item.claimableUnvestedAmount}`).join("|")}
    </span>
  );
};

const App = ({ pools = true }: { pools?: boolean }) => (
  <QueryClientProvider client={queryClient}>
    <JotaiProvider store={store}>
      <GnoswapThemeProvider>
        <EventPoller />
        <BalanceProbe />
        <IncentivizePoolHistoryContainer />
        {pools && (
          <>
            <PoolHistoryProbe poolPath={POOL_A} testId="pool-a-history" />
            <PoolHistoryProbe poolPath={POOL_B} testId="pool-b-history" />
          </>
        )}
      </GnoswapThemeProvider>
    </JotaiProvider>
  </QueryClientProvider>
);

const findClaimButtons = () => screen.findAllByRole("button", { name: "Claim" });
const claimable = (index = 0) =>
  screen.getAllByText(CLAIMABLE_LABEL)[index].closest(".row")?.querySelector(".value")?.textContent;
const modal = () => store.get(CommonState.transactionModalData);

describe("IncentivizePoolHistoryContainer incentive recovery", () => {
  describe("removing an ended incentive", () => {
    it("holds the claim while the transaction settles, then refreshes address and pool history and balances", async () => {
      world.incentives = [INCENTIVE_A, INCENTIVE_B];
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
      render(<App />);

      const [claimA, claimB] = await findClaimButtons();
      await waitFor(() => expect(screen.getByTestId("pool-b-history")).toHaveTextContent("9:N:5000000"));
      expect(claimA).toBeEnabled();

      fireEvent.click(claimA);

      await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: REMOVE_TX }));
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledWith({ poolPath: POOL_A, incentiveID: "7" });
      expect(poolRepository.collectExternalIncentivePenalty).not.toHaveBeenCalled();
      expect(claimA).toBeDisabled();
      expect(claimB).toBeDisabled();

      // The transaction is confirmed, but the indexer has not reached its block: the fee shows, the list does not.
      world.gnotAmount = 4_900_000;
      await tick(TX_HEIGHT - 1);
      await waitFor(() => expect(screen.getByTestId("gnot-balance")).toHaveTextContent("4900000"));
      expect(claimable()).toBe("5 USDC");
      expect(claimA).toBeDisabled();
      expect(poolRepository.getPoolStakingListByAddress).toHaveBeenCalledTimes(1);

      // Once the indexer has the transaction, every consumer of the recovered incentive follows the server.
      world.incentives[0] = RECOVERED_A;
      world.grc20Amount = "6000000";
      await tick(TX_HEIGHT);

      await waitFor(() => expect(claimable()).toBe("0 USDC"));
      expect(screen.getAllByText(REMAINING_LABEL)[0].closest(".row")).toHaveTextContent("0 USDC");
      expect(screen.getByTestId("pool-a-history")).toHaveTextContent("7:Y:0");
      expect(screen.getByTestId("grc20-balance")).toHaveTextContent("6000000");
      expect(claimA).toBeDisabled();
      expect(poolRepository.getPoolStakingListByAddress).toHaveBeenCalledTimes(2);

      // The other pool and its still-claimable incentive are left alone.
      expect(screen.getByTestId("pool-b-history")).toHaveTextContent("9:N:5000000");
      expect(
        poolRepository.getPoolStakingList.mock.calls.filter(([path]) => path === encodeURIComponent(POOL_B)),
      ).toHaveLength(1);
      await waitFor(() => expect(claimB).toBeEnabled());
    });

    it("refreshes pool history that is cached but not on screen, and leaves other pools' caches alone", async () => {
      world.incentives = [INCENTIVE_A, INCENTIVE_B];
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
      const view = render(<App />);
      const [claimA] = await findClaimButtons();
      await waitFor(() => expect(screen.getByTestId("pool-a-history")).toHaveTextContent("7:N:5000000"));
      await waitFor(() => expect(screen.getByTestId("pool-b-history")).toHaveTextContent("9:N:5000000"));
      // The pool pages are closed, so nothing observes their cached lists any more.
      view.rerender(<App pools={false} />);

      fireEvent.click(claimA);
      await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));
      world.incentives[0] = RECOVERED_A;
      await tick(TX_HEIGHT);
      await waitFor(() => expect(claimable()).toBe("0 USDC"));

      // Opening the pool pages later must not replay the old claimable state: the app never refetches on mount.
      view.rerender(<App />);
      expect(screen.getByTestId("pool-a-history")).toHaveTextContent("7:Y:0");
      expect(screen.getByTestId("pool-b-history")).toHaveTextContent("9:N:5000000");
      expect(
        poolRepository.getPoolStakingList.mock.calls.filter(([path]) => path === encodeURIComponent(POOL_B)),
      ).toHaveLength(1);
      expect(queryClient.getQueryState([QUERY_KEY.poolStakingList, POOL_B])?.isInvalidated).toBe(false);
    });

    it("offers the unwrap notice when the refund arrives as WUGNOT", async () => {
      world.incentives = [INCENTIVE_A];
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
      tokenRepository.getGrc20BalanceReceiptByAddress.mockResolvedValue({
        message: "Success",
        data: [{ path: WRAPPED_GNOT_PATH, amount: "25000000" }],
        accountBalanceApplied: true,
        balanceChanges: [{ path: WRAPPED_GNOT_PATH, amount: "25000000" }],
      });
      render(<App pools={false} />);
      const [claim] = await findClaimButtons();

      fireEvent.click(claim);
      await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));
      await tick(TX_HEIGHT);

      await waitFor(() =>
        expect(enqueue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "receive-wugnot" })),
      );
    });
  });

  describe("collecting the penalty of a refunded incentive", () => {
    it("collects without removing again and shows the new claim state once indexed", async () => {
      world.incentives = [makeIncentive({ isRefunded: "Y", remainingAmount: "0" })];
      world.txStatus[COLLECT_TX] = "SUCCESS";
      poolRepository.collectExternalIncentivePenalty.mockResolvedValue(accepted(COLLECT_TX));
      render(<App />);
      const [claim] = await findClaimButtons();

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: COLLECT_TX }));
      expect(poolRepository.collectExternalIncentivePenalty).toHaveBeenCalledWith({
        poolPath: POOL_A,
        incentiveID: "7",
      });
      expect(poolRepository.removeExternalIncentive).not.toHaveBeenCalled();
      expect(claim).toBeDisabled();

      world.incentives[0] = { ...world.incentives[0], claimableUnvestedAmount: "0" };
      await tick(TX_HEIGHT);

      await waitFor(() => expect(claimable()).toBe("0 USDC"));
      expect(screen.getByTestId("pool-a-history")).toHaveTextContent("7:Y:0");
      expect(claim).toBeDisabled();
    });
  });

  describe("attempts that did not recover the incentive", () => {
    it("treats a wallet rejection as not claimed and allows a retry", async () => {
      world.incentives = [INCENTIVE_A];
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive
        .mockResolvedValueOnce(rejectedByWallet)
        .mockResolvedValueOnce(accepted(REMOVE_TX));
      render(<App pools={false} />);
      const [claim] = await findClaimButtons();

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "rejected" }));
      await waitFor(() => expect(claim).toBeEnabled());
      expect(eventStore.count()).toBe(0);
      expect(enqueue).not.toHaveBeenCalled();
      expect(poolRepository.getPoolStakingListByAddress).toHaveBeenCalledTimes(1);
      expect(claimable()).toBe("5 USDC");

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: REMOVE_TX }));
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(2);
    });

    it("reports an on-chain failure as failed, keeps the incentive claimable and allows a retry", async () => {
      world.incentives = [INCENTIVE_A];
      world.txStatus[FAILED_TX] = "FAILED";
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive
        .mockResolvedValueOnce(failedOnChain)
        .mockResolvedValueOnce(accepted(REMOVE_TX));
      render(<App />);
      const [claim] = await findClaimButtons();

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "error" }));
      await waitFor(() => expect(claim).toBeEnabled());

      // The failed transaction still cost its fee, but nothing about the incentive changed.
      world.gnotAmount = 4_990_000;
      await tick(TX_HEIGHT);
      await waitFor(() => expect(screen.getByTestId("gnot-balance")).toHaveTextContent("4990000"));
      expect(enqueue).toHaveBeenCalledWith(
        expect.objectContaining({ description: expect.stringContaining("status.error") }),
        expect.objectContaining({ type: "error" }),
      );
      expect(enqueue).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "success" }));
      expect(poolRepository.getPoolStakingListByAddress).toHaveBeenCalledTimes(1);
      expect(claimable()).toBe("5 USDC");
      expect(claim).toBeEnabled();

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: REMOVE_TX }));
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(2);
    });

    it("shows a failure when the wallet request itself throws and allows a retry", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
      world.incentives = [INCENTIVE_A];
      world.txStatus[REMOVE_TX] = "SUCCESS";
      poolRepository.removeExternalIncentive
        .mockRejectedValueOnce(new Error("provider is not ready"))
        .mockResolvedValueOnce(accepted(REMOVE_TX));
      render(<App pools={false} />);
      const [claim] = await findClaimButtons();

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "error" }));
      await waitFor(() => expect(claim).toBeEnabled());
      expect(eventStore.count()).toBe(0);

      fireEvent.click(claim);

      await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: REMOVE_TX }));
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(2);
      consoleError.mockRestore();
    });

    it("reports an unexpected wallet response and allows retry without clearing history", async () => {
      world.incentives = [INCENTIVE_A, INCENTIVE_B];
      poolRepository.removeExternalIncentive
        .mockResolvedValueOnce(walletResponse(1, "FAILURE", ""))
        .mockResolvedValueOnce(rejectedByWallet);
      render(<App pools={false} />);
      const [claimA, claimB] = await findClaimButtons();
      fireEvent.click(claimA);

      await waitFor(() => expect(modal()).toMatchObject({ status: "error" }));
      await waitFor(() => expect(claimA).toBeEnabled());
      expect(claimB).toBeEnabled();
      expect(claimable()).toBe("5 USDC");
      expect(eventStore.count()).toBe(0);
      fireEvent.click(claimA);
      await waitFor(() => expect(modal()).toMatchObject({ status: "rejected" }));
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(2);
    });
  });

  describe("recovery synchronization failures", () => {
    it.each(["remove", "penalty"] as const)("tracks an accepted %s without Promise.withResolvers", async action => {
      const original = Promise.withResolvers;
      Object.defineProperty(Promise, "withResolvers", { value: undefined, configurable: true });
      try {
        world.incentives = [makeIncentive({ isRefunded: action === "penalty" ? "Y" : "N" })];
        world.txStatus[REMOVE_TX] = "SUCCESS";
        const send =
          action === "remove" ? poolRepository.removeExternalIncentive : poolRepository.collectExternalIncentivePenalty;
        send.mockResolvedValue(accepted(REMOVE_TX));
        render(<App pools={false} />);
        fireEvent.click((await findClaimButtons())[0]);

        await waitFor(() => expect(modal()).toMatchObject({ status: "success", txHash: REMOVE_TX }));
        expect(eventStore.count()).toBe(1);
        expect((await findClaimButtons())[0]).toBeDisabled();
        world.incentives[0] = RECOVERED_A;
        await tick(TX_HEIGHT);
        await waitFor(() => expect(claimable()).toBe("0 USDC"));
        await waitFor(() => expect(queryClient.isMutating()).toBe(0));
        expect(send).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(Promise, "withResolvers", { value: original });
      }
    });

    it.each(["provider", "pool"] as const)(
      "retains the guard through a failed %s refresh and remount, then retries only caches",
      async scope => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        try {
          world.incentives = [INCENTIVE_A, INCENTIVE_B];
          world.txStatus[REMOVE_TX] = "SUCCESS";
          poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
          const view = render(<App />);
          const [claim] = await findClaimButtons();
          await waitFor(() => expect(screen.getByTestId("pool-b-history")).toHaveTextContent("9:N:5000000"));
          fireEvent.click(claim);
          await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));

          const read =
            scope === "provider" ? poolRepository.getPoolStakingListByAddress : poolRepository.getPoolStakingList;
          read.mockRejectedValueOnce(new Error("history unavailable"));
          world.incentives[0] = RECOVERED_A;
          await tick(TX_HEIGHT);
          await screen.findByRole("button", { name: "Try Again" });
          await waitFor(() => expect(queryClient.isMutating()).toBe(0));
          if (scope === "provider") expect(claimable()).toBe("5 USDC");

          view.unmount();
          render(<App />);
          fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
          await waitFor(() => expect(claimable()).toBe("0 USDC"));
          await waitFor(() => expect(queryClient.isMutating()).toBe(0));
          expect(screen.queryByRole("button", { name: "Try Again" })).not.toBeInTheDocument();
          expect((await findClaimButtons())[0]).toBeDisabled();
          expect((await findClaimButtons())[1]).toBeEnabled();
          expect(screen.getByTestId("pool-a-history")).toHaveTextContent("7:Y:0");
          expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
          expect(poolRepository.collectExternalIncentivePenalty).not.toHaveBeenCalled();
          expect(
            poolRepository.getPoolStakingList.mock.calls.filter(([path]) => path === encodeURIComponent(POOL_B)),
          ).toHaveLength(1);
        } finally {
          consoleError.mockRestore();
        }
      },
    );

    it.each(["rpc", "indexer", "lag"] as const)(
      "bounds the wallet wait during %s trouble and reconciles without another send",
      async trouble => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        try {
          world.incentives = [INCENTIVE_A];
          poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
          render(<App pools={false} />);
          fireEvent.click((await findClaimButtons())[0]);
          await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));
          if (trouble !== "rpc") {
            world.txStatus[REMOVE_TX] = "SUCCESS";
            if (trouble === "indexer") statusRepository.getSyncInfo.mockRejectedValue(new Error("indexer unavailable"));
            await tick(TX_HEIGHT - 1);
          }

          await act(async () => {
            jest.advanceTimersByTime(70_000);
          });
          await waitFor(() => expect(queryClient.isMutating()).toBe(0));
          fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
          await waitFor(() => expect(queryClient.isMutating()).toBe(0));
          expect(claimable()).toBe("5 USDC");
          expect(await screen.findByRole("button", { name: "Try Again" })).toBeEnabled();
          expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);

          world.txStatus[REMOVE_TX] = "SUCCESS";
          world.incentives[0] = RECOVERED_A;
          world.syncHeight = TX_HEIGHT;
          statusRepository.getSyncInfo.mockImplementation(async () => ({ height: world.syncHeight }));
          fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
          await waitFor(() => expect(claimable()).toBe("0 USDC"));
          await waitFor(() => expect(queryClient.isMutating()).toBe(0));
          expect((await findClaimButtons())[0]).toBeDisabled();
          expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
        } finally {
          consoleError.mockRestore();
        }
      },
    );

    it("allows a new send only after a timed-out transaction is confirmed failed", async () => {
      world.incentives = [INCENTIVE_A];
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
      render(<App pools={false} />);
      fireEvent.click((await findClaimButtons())[0]);
      await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));
      await act(async () => {
        jest.advanceTimersByTime(70_000);
      });

      world.txStatus[REMOVE_TX] = "FAILED";
      fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Claim" })).toBeEnabled());
      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
      expect(claimable()).toBe("5 USDC");
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted("retryTxHash"));
      fireEvent.click(screen.getByRole("button", { name: "Claim" }));
      await waitFor(() => expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(2));
    });

    it("bounds a stuck status recheck and leaves another cache-only retry available", async () => {
      world.incentives = [INCENTIVE_A];
      poolRepository.removeExternalIncentive.mockResolvedValue(accepted(REMOVE_TX));
      render(<App pools={false} />);
      fireEvent.click((await findClaimButtons())[0]);
      await waitFor(() => expect(modal()).toMatchObject({ status: "success" }));
      await act(async () => {
        jest.advanceTimersByTime(70_000);
      });
      const update = jest.spyOn(eventStore, "updatePendingEvents").mockImplementation(() => new Promise(() => {}));
      try {
        fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
        await waitFor(() => expect(queryClient.isMutating()).toBe(1));
        await act(async () => {
          jest.advanceTimersByTime(10_001);
        });
        await waitFor(() => expect(queryClient.isMutating()).toBe(0));
        expect(await screen.findByRole("button", { name: "Try Again" })).toBeEnabled();
        expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
      } finally {
        update.mockRestore();
      }
    });
  });

  describe("repeated claims", () => {
    it("sends one request for a double click, shows the waiting state, and stays blocked after a remount", async () => {
      world.incentives = [INCENTIVE_A, INCENTIVE_B];
      const wallet = Promise.withResolvers<WalletResult>();
      poolRepository.removeExternalIncentive.mockReturnValue(wallet.promise);
      const view = render(<App pools={false} />);
      const [claimA, claimB] = await findClaimButtons();

      await act(async () => {
        fireEvent.click(claimA);
        fireEvent.click(claimA);
      });

      expect(poolRepository.removeExternalIncentive).toHaveBeenCalledTimes(1);
      expect(modal()).toMatchObject({ status: "loading", description: expect.stringContaining("5 USDC") });
      await waitFor(() => expect(claimA).toBeDisabled());
      // Other rows cannot open another wallet request while this one is pending.
      await waitFor(() => expect(claimB).toBeDisabled());
      view.unmount();
      render(<App pools={false} />);
      const [remountedA, remountedB] = await findClaimButtons();
      expect(remountedA).toBeDisabled();
      expect(remountedB).toBeDisabled();

      await act(async () => {
        wallet.resolve(rejectedByWallet);
      });

      await waitFor(() => expect(modal()).toMatchObject({ status: "rejected" }));
      await waitFor(() => expect(remountedA).toBeEnabled());
      expect(remountedB).toBeEnabled();
    });
  });
});
