import { act, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import React from "react";

import type { WalletClient } from "@common/clients/wallet-client";
import { TransactionEventStore } from "@common/modules/event-store/transaction-event-store";
import { EventStatus } from "@common/modules/event-store/types";
import { ERROR_VALUE } from "@common/errors/adena";
import { REPOSITION_CONFIRMATION_PENDING } from "@constants/reposition.constant";
import { useAddress } from "@hooks/common/use-address";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useManagedPosition } from "@hooks/pool/data/use-managed-position";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import SelectPriceRangeCustomReposition from "@layouts/pool/common/components/select-price-range/select-price-range-custom/SelectPriceRangeCustomReposition";
import type { AccountModel } from "@models/account/account-model";
import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { useGetRoutes } from "@query/router";
import { QUERY_KEY } from "@query/query-keys";
import { CommonState, WalletState } from "@states/index";
import { encryptId } from "@utils/common";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { tickToPrice } from "@utils/swap-utils";
import { useRepositionHandle } from "./use-reposition-handle";

jest.mock("@components/common/pool-selection-graph/PoolSelectionGraph", () => () => null);
jest.mock("@states/index", () => {
  return {
    CommonState: jest.requireActual("@states/common"),
    EarnState: jest.requireActual("@states/earn"),
    WalletState: jest.requireActual("@states/wallet"),
  };
});
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({
    getPoolPath: () => "token-a:token-b:3000",
    getPositionId: () => "1",
    back: jest.fn(),
    push: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: jest.fn() }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    beginBroadcast: () => ({ broadcastSuccess: jest.fn() }),
  }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: jest.fn() }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ getNextReferralAddress: () => null }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: mockEnqueueEvent }),
}));
jest.mock("@hooks/pool/data/use-managed-position", () => ({ useManagedPosition: jest.fn() }));
jest.mock("@hooks/pool/data/use-select-pool", () => ({ useSelectPool: jest.fn() }));
jest.mock("next/router", () => ({ useRouter: () => ({ pathname: "/earn/pool/position/reposition" }) }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("./use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({
  useTokenAmountInput: () => ({ amount: "0", changeAmount: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: jest.fn() }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: jest.fn() }));
jest.mock("@query/router", () => ({ useGetRoutes: jest.fn() }));

const poolPath = "token-a:token-b:3000";
const tokenA: TokenModel = {
  ...initialPool.tokenA,
  path: "token-a",
  type: "GRC20",
  name: "Token A",
  symbol: "TKA",
  displaySymbol: "TKA",
  decimals: 6,
  priceID: "token-a",
};
const tokenB: TokenModel = {
  ...initialPool.tokenB,
  path: "token-b",
  type: "GRC20",
  name: "Token B",
  symbol: "TKB",
  displaySymbol: "TKB",
  decimals: 6,
  priceID: "token-b",
};
const position: PoolPositionModel = {
  id: 1,
  lpTokenId: "1",
  poolPath,
  feeTier: "FEE_3000",
  staked: false,
  owner: "g1owner",
  tickLower: -100,
  tickUpper: 100,
  liquidity: 10000000000000n,
  tokenABalance: "196678919822",
  tokenBBalance: "813141175833",
  positionUsdValue: "0",
  unclaimedFeeAAmount: "0",
  unclaimedFeeBAmount: "0",
  apr: "0",
  stakedAt: "",
  rewards: [],
  claimedRewards: [],
  closed: false,
  totalClaimedUsd: "0",
  usdValue: 0,
  tokenUri: "",
  totalDailyRewardsUsd: "0",
  stakedUsdValue: "0",
  pool: {
    ...initialPool,
    poolPath,
    tokenA,
    tokenB,
    fee: "3000",
    currentTick: 0,
    tickSpacing: 1,
    price: 1,
  },
};
const poolState = {
  poolPath,
  feeTier: "FEE_3000",
  tickSpacing: 1,
  compareToken: tokenA,
  currentPrice: 1,
  minPrice: tickToPrice(position.tickLower),
  maxPrice: tickToPrice(position.tickUpper),
  sqrtPriceX96: 79228162514264337593543950336n,
  depositRatio: null,
  feeBoost: null,
  isLoading: false,
  isChangeMinMax: false,
  setCompareToken: jest.fn(),
  setMinPosition: jest.fn(),
  setMaxPosition: jest.fn(),
  resetRange: jest.fn(),
  setIsChangeMinMax: jest.fn(),
  setFullRange: jest.fn(),
};
const mockRepositionLiquidity = jest.fn();
const mockRemoveLiquidity = jest.fn();
const mockSendSwap = jest.fn();
const mockEnqueueEvent = jest.fn();
const mockUpdateBalances = jest.fn();
let queryClient: QueryClient;
let eventStore: TransactionEventStore;
let rpcFailed: boolean;
let rpcHeight: string;
let rpcReceipt: string[] | null;
const account = { address: "g1owner", chainId: "chain-1" } as AccountModel;
const walletClient = { getWalletType: () => "ADENA" } as WalletClient;

const walletResult = (hash: string, data: Record<string, unknown> = {}) => ({
  code: 0,
  status: "success",
  type: "success",
  message: "",
  data: { hash, ...data },
});

function renderReposition(client: WalletClient = walletClient) {
  const store = createStore();
  store.set(CommonState.slippage, 1.25);
  store.set(WalletState.account, account);
  store.set(WalletState.client, client);
  const hook = renderHook(() => useRepositionHandle(), {
    wrapper: ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <Provider store={store}>{children}</Provider>
      </QueryClientProvider>
    ),
  });
  return { ...hook, store };
}

describe("useRepositionHandle raw position units", () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    rpcFailed = false;
    rpcHeight = "41";
    rpcReceipt = ["1000000", "2345678"];
    eventStore = new TransactionEventStore({
      get: async () => ({
        data: { result: { height: rpcHeight, tx_result: { ResponseBase: {
          Error: rpcFailed ? "failed" : null,
          Data: rpcReceipt ? btoa(rpcReceipt.map(value => `("${value}" string)`).join("\n")) : null,
        } } } },
      }),
    });
    mockEnqueueEvent.mockReset().mockImplementation((options: {
      txHash: string;
      onUpdate: (status: EventStatus, data: string[] | null) => Promise<void>;
      onEmit: (status: EventStatus) => Promise<void>;
    }) => {
      eventStore.addEvent(
        options.txHash,
        async event => options.onUpdate(event.status, event.data),
        async event => options.onEmit(event.status),
      );
    });
    mockUpdateBalances.mockReset().mockResolvedValue(undefined);
    mockRemoveLiquidity.mockReset().mockResolvedValue(null);
    mockSendSwap.mockReset().mockResolvedValue(null);
    (useAddress as jest.Mock).mockReturnValue({ address: "g1owner" });
    (useGnoswapContext as jest.Mock).mockReturnValue({
      positionRepository: { repositionLiquidity: mockRepositionLiquidity, removeLiquidity: mockRemoveLiquidity },
      swapRouterRepository: { sendExactInSwapRoute: mockSendSwap, sendExactOutSwapRoute: mockSendSwap },
    });
    (useManagedPosition as jest.Mock).mockReset().mockReturnValue({
      selectedPosition: position, status: "ready", refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReset().mockReturnValue(poolState);
    (useTokenData as jest.Mock).mockReturnValue({ tokens: [], isFetched: true, updateBalances: mockUpdateBalances });
    (useWallet as jest.Mock).mockReturnValue({
      connected: true,
      availNetwork: true,
      account,
      currentChainId: "chain-1",
      walletClient,
    });
    (useGetRoutes as jest.Mock).mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockRepositionLiquidity.mockReset().mockResolvedValue(null);
  });

  afterEach(() => queryClient.clear());

  it("preserves the selected slippage on entry and submits it with the display quantities", async () => {
    const { result, rerender } = renderReposition();

    expect(result.current.selectedPosition).toBe(position);
    expect(result.current.currentAmounts).toEqual({ amountA: "196678.919822", amountB: "813141.175833" });
    expect(result.current.repositionAmounts).toEqual({ amountA: "196678.919822", amountB: "196678.919822" });

    await act(async () => {
      await result.current.reposition(null, null);
    });

    expect(mockRepositionLiquidity).toHaveBeenCalledTimes(1);
    expect(mockRepositionLiquidity).toHaveBeenCalledWith(
      expect.objectContaining({
        lpTokenId: "1",
        tokenAAmount: "196678.919822",
        tokenBAmount: "196678.919822",
        slippage: 1.25,
        caller: "g1owner",
      }),
    );

    (useManagedPosition as jest.Mock).mockReturnValue({ selectedPosition: position, status: "ready", refetch: jest.fn() });
    rerender();

    expect(result.current.selectedPosition).toBe(position);
    expect(result.current.currentAmounts).toEqual({ amountA: "196678.919822", amountB: "813141.175833" });
    expect(result.current.repositionAmounts).toEqual({ amountA: "196678.919822", amountB: "196678.919822" });
  });

  it("keeps both required deposit caps positive for a one-unit in-range reposition", async () => {
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: { ...position, tokenABalance: "1", tokenBBalance: "1" },
      status: "ready",
      refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    const { result } = renderReposition();

    expect(result.current.isSkipSwap).toBe(true);
    expect(result.current.repositionAmounts).toEqual({ amountA: "0.000001", amountB: "0.000001" });

    await act(async () => {
      await result.current.reposition(null, null);
    });
    expect(mockRepositionLiquidity).toHaveBeenCalledWith(
      expect.objectContaining({ tokenAAmount: "0.000001", tokenBAmount: "0.000001" }),
    );
  });

  it("blocks removal when the selected no-swap range cannot mint liquidity", async () => {
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: { ...position, tokenABalance: "0", tokenBBalance: "1" },
      status: "ready",
      refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    const { result } = renderReposition();

    expect(result.current.buttonType).toBe("INSUFFICIENT_LIQUIDITY");
    await act(async () => {
      await result.current.removePosition();
    });
    expect(mockRemoveLiquidity).not.toHaveBeenCalled();
  });

  it("allows a one-sided deposit when the price is above the entire new range", async () => {
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: { ...position, tokenABalance: "0", tokenBBalance: "1" },
      status: "ready",
      refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(-10) });
    const { result } = renderReposition();

    expect(result.current.isSkipSwap).toBe(true);
    expect(result.current.repositionAmounts).toEqual({ amountA: "0", amountB: "0.000001" });
    await act(async () => {
      await result.current.reposition(null, null);
    });
    expect(mockRepositionLiquidity).toHaveBeenCalledWith(
      expect.objectContaining({ tokenAAmount: "0", tokenBAmount: "0.000001" }),
    );
  });

  it("blocks removal below a one-sided range when the final token A cap cannot mint", async () => {
    const currentTick = -665040;
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: {
        ...position,
        tokenABalance: "1644230324796",
        tokenBBalance: "0",
        pool: { ...position.pool, currentTick },
      },
      status: "ready",
      refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReturnValue({
      ...poolState,
      tickSpacing: 60,
      currentPrice: tickToPrice(currentTick),
      sqrtPriceX96: tickToSqrtPriceX96(currentTick),
      minPrice: tickToPrice(-664980),
      maxPrice: tickToPrice(-664920),
    });
    const { result } = renderReposition();

    expect(result.current.isSkipSwap).toBe(true);
    expect(result.current.repositionAmounts).toBeNull();
    expect(result.current.buttonType).toBe("INSUFFICIENT_LIQUIDITY");
    await act(async () => {
      await result.current.removePosition();
    });
    expect(mockRemoveLiquidity).not.toHaveBeenCalled();
  });

  it("keeps confirmed removal fresh after a later rejection and modal exit", async () => {
    const rpcKey = [QUERY_KEY.poolLiquidity, poolPath];
    const dbKey = [QUERY_KEY.poolFromDb, poolPath];
    const positionsKey = [QUERY_KEY.positions, "chain-1", "g1owner", poolPath, 2, 10, true];
    const rewardsKey = [QUERY_KEY.positionRewards, "chain-1", "g1owner", poolPath];
    const otherKey = [QUERY_KEY.poolLiquidity, "token-a:token-b:500"];
    [rpcKey, dbKey, positionsKey, rewardsKey, otherKey].forEach(key => queryClient.setQueryData(key, "before"));
    mockRemoveLiquidity.mockResolvedValue(walletResult("remove"));
    mockRepositionLiquidity.mockResolvedValue({ ...walletResult(""), code: 4000, data: null });
    const { result, unmount } = renderReposition();

    const removal = result.current.removePosition();
    let removalFinished = false;
    void removal.then(() => { removalFinished = true; });
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    expect(removalFinished).toBe(false);
    expect(queryClient.getQueryState(rpcKey)?.isInvalidated).toBe(false);

    await act(async () => {
      await eventStore.updatePendingEvents();
      expect((await removal)?.code).toBe(0);
    });
    expect(queryClient.getQueryState(rpcKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(dbKey)?.isInvalidated).toBe(false);
    await act(async () => {
      expect((await result.current.reposition(null, null))?.code).toBe(4000);
    });
    expect(mockEnqueueEvent).toHaveBeenCalledTimes(1);
    unmount();

    await eventStore.emitAllEvents(40);
    expect(queryClient.getQueryState(positionsKey)?.isInvalidated).toBe(false);
    await eventStore.emitAllEvents(41);
    [dbKey, positionsKey, rewardsKey].forEach(key => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
  });

  it("refreshes every submitted swap hop after confirmation even if the add is rejected", async () => {
    const routePaths = [poolPath, "token-b:token-c:500", "token-c:token-d:3000"];
    const rpcKeys = routePaths.map(path => [QUERY_KEY.poolSqrtPriceX96, path]);
    const dbKeys = routePaths.map(path => [QUERY_KEY.poolFromDb, path]);
    const otherKey = [QUERY_KEY.poolSqrtPriceX96, "token-b:token-c:3000"];
    [...rpcKeys, ...dbKeys, otherKey].forEach(key => queryClient.setQueryData(key, "before"));
    (useGetRoutes as jest.Mock).mockReturnValue({
      data: { amount: "100000000000", estimatedRoutes: [{ pools: routePaths.map(path => ({ poolPath: path })) }] },
      isLoading: false,
      isError: false,
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    mockSendSwap.mockResolvedValue(walletResult("swap"));
    mockRepositionLiquidity.mockResolvedValue({ ...walletResult(""), code: 4000, data: null });
    const { result, unmount } = renderReposition();
    const swapping = result.current.swapRemainToken();
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryState(rpcKeys[0])?.isInvalidated).toBe(false);
    await act(async () => { await eventStore.updatePendingEvents(); });
    const confirmedSwap = await swapping;
    expect(confirmedSwap?.code).toBe(0);
    expect(confirmedSwap?.data?.resultToken).toEqual(tokenA);
    expect(confirmedSwap?.data?.resultAmount).toBe("2.345678");
    rpcKeys.forEach(key => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    dbKeys.forEach(key => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false));
    await act(async () => {
      await result.current.reposition(confirmedSwap?.data?.resultToken ?? null, confirmedSwap?.data?.resultAmount ?? null);
    });
    expect(mockRepositionLiquidity).toHaveBeenCalledWith(expect.objectContaining({ tokenAAmount: "196681.2655" }));
    unmount();
    await eventStore.emitAllEvents(41);
    dbKeys.forEach(key => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
  });

  it("retains the confirmed swap refresh when its receipt has no usable output amount", async () => {
    const key = [QUERY_KEY.poolLiquidity, poolPath];
    queryClient.setQueryData(key, "before");
    (useGetRoutes as jest.Mock).mockReturnValue({
      data: { amount: "1000000", estimatedRoutes: [{ pools: [{ poolPath }] }] },
      isLoading: false,
      isError: false,
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    rpcReceipt = null;
    mockSendSwap.mockResolvedValue(walletResult("swap"));
    const { result } = renderReposition();
    const swapping = result.current.swapRemainToken();
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    await act(async () => {
      await eventStore.updatePendingEvents();
      expect((await swapping)?.data?.resultAmount).toBeNull();
    });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("uses RPC success when the wallet returned a failure with a transaction hash", async () => {
    const key = [QUERY_KEY.poolLiquidity, poolPath];
    queryClient.setQueryData(key, "before");
    mockRemoveLiquidity.mockResolvedValue({ ...walletResult("confirmed"), code: 4001, status: "error" });
    const { result } = renderReposition();
    const removal = result.current.removePosition();
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    await act(async () => { await eventStore.updatePendingEvents(); });
    expect((await removal)?.code).toBe(0);
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it.each(["ADENA", "SOCIAL_WALLET"])("tracks the final %s transaction through RPC and indexing", async walletType => {
    const activeClient = { getWalletType: () => walletType } as WalletClient;
    (useWallet as jest.Mock).mockReturnValue({
      connected: true, availNetwork: true, account, currentChainId: "chain-1", walletClient: activeClient,
    });
    const rpcKey = [QUERY_KEY.poolLiquidity, poolPath];
    const dbKey = [QUERY_KEY.poolFromDb, poolPath];
    [rpcKey, dbKey].forEach(key => queryClient.setQueryData(key, "before"));
    mockRepositionLiquidity.mockResolvedValue(walletResult("add"));
    const { result } = renderReposition(activeClient);
    const adding = result.current.reposition(null, null);
    let completed = false;
    void adding.then(() => { completed = true; });
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    expect(completed).toBe(false);
    expect(queryClient.getQueryState(rpcKey)?.isInvalidated).toBe(false);
    await act(async () => {
      await eventStore.updatePendingEvents();
      expect((await adding)?.code).toBe(0);
    });
    expect(queryClient.getQueryState(rpcKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(dbKey)?.isInvalidated).toBe(false);
    await eventStore.emitAllEvents(41);
    expect(queryClient.getQueryState(dbKey)?.isInvalidated).toBe(true);
  });

  it("does not treat an RPC failure or a missing transaction hash as confirmation", async () => {
    const key = [QUERY_KEY.poolLiquidity, poolPath];
    queryClient.setQueryData(key, "before");
    mockRemoveLiquidity.mockResolvedValue(walletResult("failed"));
    rpcFailed = true;
    const { result } = renderReposition();
    const removal = result.current.removePosition();
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    await act(async () => {
      await eventStore.updatePendingEvents();
      expect(await removal).toBeNull();
    });
    await eventStore.emitAllEvents(41);
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    mockRemoveLiquidity.mockResolvedValue(walletResult(""));
    expect(await result.current.removePosition()).toBeNull();
    expect(mockEnqueueEvent).toHaveBeenCalledTimes(1);
  });

  it("stops waiting for an unknown removal but refreshes when it is later confirmed", async () => {
    jest.useFakeTimers();
    try {
      const positionsKey = [QUERY_KEY.positions, "chain-1", "g1owner", poolPath, 2, 10, true];
      queryClient.setQueryData(positionsKey, "before");
      mockRemoveLiquidity.mockResolvedValue(walletResult("pending"));
      rpcHeight = "";
      const { result } = renderReposition();

      const removal = result.current.removePosition();
      await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
      await eventStore.updatePendingEvents();
      jest.advanceTimersByTime(60_000);
      expect(await removal).toMatchObject({
        type: REPOSITION_CONFIRMATION_PENDING,
        status: "pending",
        data: { hash: "pending" },
      });
      expect(queryClient.getQueryState(positionsKey)?.isInvalidated).toBe(false);

      rpcHeight = "41";
      await eventStore.updatePendingEvents();
      await eventStore.emitAllEvents(41);
      expect(queryClient.getQueryState(positionsKey)?.isInvalidated).toBe(true);
      expect(mockRemoveLiquidity).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("stops without Retry when the wallet may have sent a step but did not answer", async () => {
    mockRemoveLiquidity.mockResolvedValue({
      code: ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.status,
      status: "failure",
      type: ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.type,
      message: "Adena did not answer in time",
      data: { hash: "" },
    });
    const { result } = renderReposition();

    expect(await result.current.removePosition()).toMatchObject({
      type: REPOSITION_CONFIRMATION_PENDING,
      status: "pending",
    });
    expect(mockEnqueueEvent).not.toHaveBeenCalled();
  });

  it("does not start or finish an old reposition after a wallet network change", async () => {
    (useGetRoutes as jest.Mock).mockReturnValue({
      data: { amount: "100000000000", estimatedRoutes: [{ pools: [{ poolPath }] }] },
      isLoading: false,
      isError: false,
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    const { result, store } = renderReposition();
    const { removePosition, swapRemainToken, reposition } = result.current;
    act(() => store.set(WalletState.account, { ...account, chainId: "other" }));

    await act(async () => {
      await removePosition();
      await swapRemainToken();
      await reposition(null, null);
    });

    expect(mockRemoveLiquidity).not.toHaveBeenCalled();
    expect(mockSendSwap).not.toHaveBeenCalled();
    expect(mockRepositionLiquidity).not.toHaveBeenCalled();
  });

  it("does not submit reposition steps on an unavailable network", async () => {
    (useWallet as jest.Mock).mockReturnValue({
      connected: true, availNetwork: false, account, currentChainId: "chain-1", walletClient,
    });
    (useGetRoutes as jest.Mock).mockReturnValue({
      data: { amount: "100000000000", estimatedRoutes: [{ pools: [{ poolPath }] }] },
      isLoading: false,
      isError: false,
    });
    (useSelectPool as jest.Mock).mockReturnValue({ ...poolState, maxPrice: tickToPrice(200) });
    const { result } = renderReposition();

    await act(async () => {
      await result.current.removePosition();
      await result.current.swapRemainToken();
      await result.current.reposition(null, null);
    });

    expect(mockRemoveLiquidity).not.toHaveBeenCalled();
    expect(mockSendSwap).not.toHaveBeenCalled();
    expect(mockRepositionLiquidity).not.toHaveBeenCalled();
  });

  it("submits pool-ordered ticks when the quote token is selected as the price base", async () => {
    const asymmetric = { ...position, tickLower: -120, tickUpper: 250 };
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: asymmetric, status: "ready", refetch: jest.fn(),
    });
    (useSelectPool as jest.Mock).mockReturnValue({
      ...poolState,
      compareToken: tokenB,
      minPrice: tickToPrice(-250),
      maxPrice: tickToPrice(120),
    });
    const { result } = renderReposition();
    await act(async () => { await result.current.reposition(null, null); });
    expect(mockRepositionLiquidity).toHaveBeenCalledWith(expect.objectContaining({
      minTick: -120,
      maxTick: 250,
      slippage: 1.25,
    }));
  });

  it.each([
    ["resetting the range", tokenA.path],
    ["refetching the same position", tokenB.path],
  ])("submits the original ticks after switching the price base and %s", async (action, expectedTokenPath) => {
    const original = { ...position, tickLower: -120, tickUpper: 240 };
    (useManagedPosition as jest.Mock).mockReturnValue({
      selectedPosition: original,
      status: "ready",
      refetch: jest.fn(),
    });
    (useGnoswapContext as jest.Mock).mockReturnValue({
      currentChainId: "chain-1",
      positionRepository: { repositionLiquidity: mockRepositionLiquidity },
    });
    (useGetRoutes as jest.Mock).mockReturnValue({
      data: { amount: "1000000", estimatedRoutes: [{ pools: [{ poolPath }] }] },
      isLoading: false,
      isError: false,
    });
    queryClient.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
    queryClient.setQueryData([QUERY_KEY.poolFromDb, encryptId(poolPath)], original.pool);
    queryClient.setQueryData([QUERY_KEY.poolLiquidity, poolPath, "chain-1"], original.liquidity);
    queryClient.setQueryData([QUERY_KEY.poolSqrtPriceX96, poolPath, "chain-1"], poolState.sqrtPriceX96);
    (useSelectPool as jest.Mock).mockImplementation(jest.requireActual("./use-select-pool").useSelectPool);

    const { result, rerender } = renderReposition();
    await waitFor(() => expect(result.current.isLoadingPosition).toBe(false));
    const rangeEditor = () => (
      <SelectPriceRangeCustomReposition
        tokenA={result.current.tokenA!}
        tokenB={result.current.tokenB!}
        selectPool={{ ...result.current.selectPool, renderState: () => "NONE" }}
        priceRangeType="Custom"
        changePriceRange={result.current.changePriceRange}
        changeStartingPrice={jest.fn()}
        showDim={false}
        defaultPrice={null}
        handleSwapValue={jest.fn()}
        resetRange={result.current.resetRange}
        isEmptyLiquidity={false}
        isKeepToken={false}
      />
    );
    const editor = render(rangeEditor());
    act(() => {
      const range = result.current.selectPool;
      range.setCompareToken(tokenB);
      range.setMinPosition(tickToPrice(-original.tickUpper));
      range.setMaxPosition(tickToPrice(-original.tickLower));
    });
    expect(result.current.selectPool.compareToken?.path).toBe(tokenB.path);
    if (action === "resetting the range") {
      await act(async () => result.current.resetRange());
    } else {
      (useManagedPosition as jest.Mock).mockReturnValue({
        selectedPosition: { ...original },
        status: "ready",
        refetch: jest.fn(),
      });
      rerender();
      editor.rerender(rangeEditor());
    }
    await act(async () => { await result.current.reposition(null, null); });

    expect(mockRepositionLiquidity).toHaveBeenCalledWith(expect.objectContaining({ minTick: -120, maxTick: 240 }));
    expect(result.current.selectPool.compareToken?.path).toBe(expectedTokenPath);
  });
});
