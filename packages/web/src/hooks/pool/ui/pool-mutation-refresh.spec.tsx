import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import React from "react";

import { TransactionEventStore } from "@common/modules/event-store/transaction-event-store";
import { EventStatus } from "@common/modules/event-store/types";
import { RANGE_STATUS_OPTION } from "@constants/option.constant";
import { initialPool } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import { useGetPositionsByAddress } from "@query/positions/use-get-positions-by-address";
import RemovePositionModalContainer from "@layouts/pool/pool-remove/containers/remove-position-modal-container/RemovePositionModalContainer";
import { encryptId } from "@utils/common";
import { getReadyPoolState } from "@utils/pool-state-utils";
import { confirmedPositionRemovalsKey, markPositionRemovalsIndexed, recordConfirmedPositionRemovals } from "@utils/position-removal-cache";
import { useDecreasePositionModal } from "./use-decrease-position-modal";
import { useIncreasePositionModal } from "./use-increase-position-modal";
import { usePoolAddLiquidityConfirmModal } from "./use-pool-add-liquidity-confirm-modal";

const mockSetModalContent = jest.fn();
const mockSetOpenedModal = jest.fn();
const mockEnqueueEvent = jest.fn();
const mockUpdateBalances = jest.fn();
const mockCreate = jest.fn();
const mockAdd = jest.fn();
const mockIncrease = jest.fn();
const mockDecrease = jest.fn();
const mockRemove = jest.fn();
const mockGetPositionsByAddress = jest.fn();
const mockGetAllPositionsByAddress = jest.fn();
let mockQueryClient: QueryClient;
const mockBroadcast = {
  broadcastLoading: jest.fn(), broadcastRejected: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn(), openModal: jest.fn(),
};
const mockBroadcastHandler = { beginBroadcast: () => mockBroadcast };
let mockWalletType: "ADENA" | "SOCIAL_WALLET";
const mockAccount = { address: "g1owner", chainId: "chain-1" };
const mockWalletClient = { getWalletType: () => mockWalletType };
const mockWalletStore = {
  get: (key: string) => {
    switch (key) {
      case "walletAccount": return mockAccount;
      case "walletClient": return mockWalletClient;
      case "openedModal": return mockSetOpenedModal.mock.lastCall?.[0];
      case "modalContent": return mockSetModalContent.mock.lastCall?.[0];
    }
  },
};

jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQueryClient: () => mockQueryClient,
}));
jest.mock("jotai", () => ({
  ...jest.requireActual("jotai"),
  useSetAtom: (key: string) => key === "modalContent" ? mockSetModalContent : mockSetOpenedModal,
  useAtom: (key: string) => key === "modalContent" ? [null, mockSetModalContent] : [false, mockSetOpenedModal],
  useStore: () => mockWalletStore,
}));
jest.mock("@states/index", () => ({
  CommonState: { openedModal: "openedModal", modalContent: "modalContent" },
  WalletState: { account: "walletAccount", client: "walletClient" },
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "g1owner" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ back: jest.fn(), push: jest.fn(), pathname: "/earn/add", asPath: "/remove" }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    beginBroadcast: () => ({
      openModal: jest.fn(),
      broadcastLoading: jest.fn(), broadcastRejected: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn(),
    }),
  }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: () => ({}) }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ removeReferrerFromLocalStorage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: mockEnqueueEvent }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: {
      increaseLiquidity: mockIncrease,
      decreaseLiquidity: mockDecrease,
      removeLiquidity: mockRemove,
      getPositionsByAddress: mockGetPositionsByAddress,
      getAllPositionsByAddress: mockGetAllPositionsByAddress,
    },
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [], isFetched: true, displayBalanceMap: {},
    displayBalanceStringMap: { "token-a": "10", "token-b": "10" }, updateBalances: mockUpdateBalances,
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    account: mockAccount, currentChainId: "chain-1", walletClient: mockWalletClient,
    availNetwork: true, isSwitchNetwork: false,
  }),
}));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({ pooledTokenInfos: [{ token: mockTokenA, displayAmount: "1" }, { token: mockTokenB, displayAmount: "1" }] }),
}));
jest.mock("@query/pools", () => ({
  useGetPoolCreationFee: () => ({ data: "0", refetch: jest.fn() }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-modal/PoolAddConfirmModal", () => () => null);
jest.mock("@layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer", () => () => null);
jest.mock("@layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer", () => () => null);
jest.mock("@layouts/pool/pool-remove/components/remove-position-modal/RemovePositionModal", () =>
  function MockRemovePositionModal({ onSubmit }: { onSubmit: () => void }) {
    return <button onClick={onSubmit}>remove</button>;
  },
);

const mockTokenA = { ...initialPool.tokenA, path: "token-a", symbol: "A", displaySymbol: "A", decimals: 6 };
const mockTokenB = { ...initialPool.tokenB, path: "token-b", symbol: "B", displaySymbol: "B", decimals: 6 };
const poolPath = "token-a:token-b:3000";
const secondPool = "token-a:token-b:500";
const position = { id: 1, lpTokenId: "1", poolPath, pool: { tokenA: mockTokenA, tokenB: mockTokenB } };
const response = { code: 0, status: "success", type: "success", message: "", data: { hash: "tx" } };
const amountA = { token: mockTokenA, amount: "1", usdValue: "1" };
const amountB = { token: mockTokenB, amount: "1", usdValue: "1" };

describe("liquidity mutation event refresh", () => {
  let events: TransactionEventStore;

  beforeEach(() => {
    mockQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
    mockWalletType = "ADENA";
    events = new TransactionEventStore({ get: async () => ({
      data: { result: { height: "41", tx_result: { ResponseBase: { Error: null } } } },
    }) });
    mockGetPositionsByAddress.mockReset();
    mockEnqueueEvent.mockReset().mockImplementation((options: {
      txHash: string;
      onUpdate: (status: EventStatus, data: string[] | null) => Promise<void>;
      onEmit: (status: EventStatus) => Promise<void>;
    }) => events.addEvent(options.txHash, event => options.onUpdate(event.status, event.data), event => options.onEmit(event.status)));
    mockSetModalContent.mockReset();
    mockSetOpenedModal.mockReset();
    mockUpdateBalances.mockReset().mockResolvedValue(undefined);
    [mockCreate, mockAdd, mockIncrease, mockDecrease, mockRemove].forEach(mock => mock.mockReset().mockResolvedValue(response));
  });
  afterEach(() => mockQueryClient.clear());

  it.each(
    ["ADENA", "SOCIAL_WALLET"].flatMap(wallet =>
      ["create", "add", "increase", "decrease", "remove"].map(action => [wallet, action]),
    ),
  )("%s %s refreshes affected caches at the actual event boundaries",
    async (wallet, action) => {
      mockWalletType = wallet as typeof mockWalletType;
      const rpc = [QUERY_KEY.poolLiquidity, poolPath, "chain-1"];
      const price = [QUERY_KEY.poolSqrtPriceX96, poolPath, "chain-1"];
      const indexed = [QUERY_KEY.poolFromDb, encryptId(poolPath)];
      const positions = [QUERY_KEY.positions, "chain-1", "g1owner", poolPath, 2, 10, true];
      const rewards = [QUERY_KEY.positionRewards, "chain-1", "g1owner", poolPath];
      const other = [QUERY_KEY.poolLiquidity, secondPool];
      const unrelated = [QUERY_KEY.poolLiquidity, "token-a:token-b:10000"];
      const secondIndexed = [QUERY_KEY.poolFromDb, secondPool];
      [positions, rewards, other, unrelated, secondIndexed].forEach(key => mockQueryClient.setQueryData(key, "before"));
      const pool = { price: 1, currentTick: 0 };
      mockQueryClient.setQueryDefaults(indexed, { queryFn: async () => pool });
      mockQueryClient.setQueryDefaults(rpc, { queryFn: async () => 1000n });
      mockQueryClient.setQueryDefaults(price, { queryFn: async () => 2n ** 96n });
      mockQueryClient.setQueryData(indexed, pool);
      mockQueryClient.setQueryData(rpc, 1000n);
      mockQueryClient.setQueryData(price, 2n ** 96n);

      if (action === "create" || action === "add") {
        const selectPool = {
          poolPath, isCreate: action === "create", tickSpacing: 1, compareToken: mockTokenA,
          depositRatio: 50, currentPrice: 1, minPrice: 0.9, maxPrice: 1.1,
          selectedFullRange: false, feeTier: "FEE_3000", feeBoost: 1, startPrice: 1,
        };
        const props = {
          tokenA: mockTokenA, tokenB: mockTokenB, tokenAAmountInput: amountA, tokenBAmountInput: amountB,
          selectPool, slippage: 0.5, swapFeeTier: "FEE_3000", createPool: mockCreate, addLiquidity: mockAdd,
        } as unknown as Parameters<typeof usePoolAddLiquidityConfirmModal>[0];
        const { result } = renderHook(() => usePoolAddLiquidityConfirmModal(props));
        act(() => result.current.openAddPositionModal());
      } else if (action === "increase") {
        const props = {
          selectedPosition: position, tokenA: mockTokenA, tokenB: mockTokenB,
          quotedPoolState: getReadyPoolState(mockQueryClient, poolPath, "chain-1"),
          tokenAAmountInput: amountA, tokenBAmountInput: amountB, slippage: 0.5, swapFeeTier: "FEE_3000",
          minPriceStr: "0.9", maxPriceStr: "1.1", rangeStatus: RANGE_STATUS_OPTION.IN,
          isDepositTokenA: true, isDepositTokenB: true,
        } as unknown as Parameters<typeof useIncreasePositionModal>[0];
        const { result } = renderHook(() => useIncreasePositionModal(props));
        act(() => result.current.openModal());
      } else if (action === "decrease") {
        const props = {
          positionId: "1", tokenA: mockTokenA, tokenB: mockTokenB, slippage: 0.5, swapFeeTier: "FEE_3000",
          minPriceStr: "0.9", maxPriceStr: "1.1", rangeStatus: RANGE_STATUS_OPTION.IN,
          calculatedLiquidity: "10", pooledTokenInfos: { poolAmountA: "1", poolAmountB: "1" }, refetchPositions: jest.fn(),
        } as unknown as Parameters<typeof useDecreasePositionModal>[0];
        const { result } = renderHook(() => useDecreasePositionModal(props));
        act(() => result.current.openModal());
      } else {
        render(<RemovePositionModalContainer
          broadcast={mockBroadcastHandler}
          selectedPositions={[{ ...position, liquidity: 10n } as never, { ...position, id: 2, lpTokenId: "2", poolPath: secondPool, liquidity: 10n } as never]}
          allPosition={[{ ...position, liquidity: 10n } as never, { ...position, id: 2, lpTokenId: "2", poolPath: secondPool, liquidity: 10n } as never]}
          positionLiquidities={{ "1": BigNumber(10), "2": BigNumber(10) }}
          refetchPositions={jest.fn()}
        />);
        fireEvent.click(screen.getByText("remove"));
      }
      if (action !== "remove") {
        const modal = mockSetModalContent.mock.calls[0][0] as React.ReactElement<{ confirm: () => Promise<void> | void }>;
        await act(async () => { await modal.props.confirm(); });
      }
      await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
      expect(mockQueryClient.getQueryState(rpc)?.isInvalidated).toBe(false);
      expect(mockQueryClient.getQueryState(indexed)?.isInvalidated).toBe(false);
      await act(async () => { await events.updatePendingEvents(); });
      expect(mockQueryClient.getQueryState(rpc)?.isInvalidated).toBe(true);
      expect(mockQueryClient.getQueryState(price)?.isInvalidated).toBe(action === "create");
      expect(mockQueryClient.getQueryState(indexed)?.isInvalidated).toBe(false);
      await events.emitAllEvents(40);
      expect(mockQueryClient.getQueryState(positions)?.isInvalidated).toBe(false);
      await events.emitAllEvents(41);
      [indexed, positions, rewards].forEach(key => expect(mockQueryClient.getQueryState(key)?.isInvalidated).toBe(true));
      expect(mockQueryClient.getQueryState(other)?.isInvalidated).toBe(action === "remove");
      expect(mockQueryClient.getQueryState(secondIndexed)?.isInvalidated).toBe(action === "remove");
      expect(mockQueryClient.getQueryState(unrelated)?.isInvalidated).toBe(false);
    },
  );

  it("hides a confirmed full removal across active list identities until the indexed position catches up", async () => {
    const removed = { ...position, id: 999, lpTokenId: "165", liquidity: 138854n, closed: false };
    const retained = { ...position, id: 164, lpTokenId: "164", liquidity: 10n, closed: false };
    let indexed = false;
    let openIndexed = false;
    let reopened = false;
    mockGetPositionsByAddress.mockImplementation(async (address: string, options: { withClosed?: boolean; poolPath?: string }) => {
      if (address === "g1other") return { positions: [removed], totalCount: 1 };
      if (options.poolPath === encodeURIComponent(secondPool)) return { positions: [], totalCount: 0 };
      if (reopened) return { positions: [{ ...removed, liquidity: 200000n }, retained], totalCount: 2 };
      if (!options.withClosed && openIndexed) return { positions: [retained], totalCount: 1 };
      return {
        positions: [
          indexed && options.withClosed ? { ...removed, closed: true, liquidity: 0n } : removed,
          retained,
        ],
        totalCount: 2,
      };
    });
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={mockQueryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => ({
      open: useGetPositionsByAddress({ address: "g1owner", poolPath, page: 1, limit: 20, withClosed: false }, { refetchInterval: false }),
      all: useGetPositionsByAddress({ address: "g1owner", poolPath, page: 1, limit: 20, withClosed: true }, { refetchInterval: false }),
      other: useGetPositionsByAddress({ address: "g1other", poolPath, withClosed: false }, { refetchInterval: false }),
      unrelated: useGetPositionsByAddress({ address: "g1owner", poolPath: secondPool, withClosed: false }, { refetchInterval: false }),
    }), { wrapper });
    await waitFor(() => expect(result.current.open.data?.positions).toHaveLength(2));
    await waitFor(() => expect(result.current.other.data?.positions).toHaveLength(1));
    await waitFor(() => expect(result.current.all.data?.positions).toHaveLength(2));

    render(<RemovePositionModalContainer
      broadcast={mockBroadcastHandler}
      selectedPositions={[removed as never]}
      allPosition={[removed as never, retained as never]}
      positionLiquidities={{ "165": BigNumber("138854") }}
      refetchPositions={jest.fn()}
    />);
    fireEvent.click(screen.getByText("remove"));
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    expect(mockRemove).toHaveBeenCalledWith(expect.objectContaining({ lpTokenIds: ["165"] }));
    expect(result.current.open.data?.positions).toHaveLength(2);

    await act(async () => { await events.updatePendingEvents(); });
    await waitFor(() => expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["164"]));
    expect(result.current.open.data?.totalCount).toBe(1);
    expect(result.current.all.data?.positions[0]).toEqual(expect.objectContaining({ lpTokenId: "165", closed: true, liquidity: 0n }));
    expect(result.current.other.data?.positions).toHaveLength(1);

    await act(async () => { await result.current.open.refetch(); });
    expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["164"]);
    await act(async () => { await events.emitAllEvents(41); });
    await act(async () => { await result.current.open.refetch(); });
    expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["164"]);
    await act(async () => { await result.current.unrelated.refetch(); });
    expect(mockQueryClient.getQueryData([QUERY_KEY.confirmedPositionRemovals, "chain-1", "g1owner"])).toHaveLength(1);

    indexed = true;
    await act(async () => { await result.current.all.refetch(); });
    expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["164"]);
    expect(mockQueryClient.getQueryData([QUERY_KEY.confirmedPositionRemovals, "chain-1", "g1owner"])).toHaveLength(1);
    openIndexed = true;
    await act(async () => { await result.current.open.refetch(); });
    await waitFor(() => expect(mockQueryClient.getQueryData([QUERY_KEY.confirmedPositionRemovals, "chain-1", "g1owner"])).toEqual([]));
    expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["164"]);
    expect(result.current.all.data?.positions[0]).toEqual(expect.objectContaining({ lpTokenId: "165", closed: true }));
    expect(result.current.other.data?.positions).toHaveLength(1);
    reopened = true;
    await act(async () => { await result.current.open.refetch(); });
    await waitFor(() => expect(result.current.open.data?.positions.map(item => item.lpTokenId)).toEqual(["165", "164"]));
  });

  it("counts off-page removals only while the full server result still includes them", async () => {
    const removed = { ...position, lpTokenId: "165", liquidity: 10n, closed: false };
    const retained = { ...position, lpTokenId: "164", liquidity: 20n, closed: false };
    const another = { ...position, lpTokenId: "166", liquidity: 30n, closed: false };
    let serverRows = [retained, removed, another];
    mockGetPositionsByAddress.mockImplementation(async () => ({ positions: [retained], totalCount: serverRows.length }));
    mockGetAllPositionsByAddress.mockImplementation(async () => ({ positions: serverRows, totalCount: serverRows.length }));
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={mockQueryClient}>{children}</QueryClientProvider>
    );
    mockGetAllPositionsByAddress.mockRejectedValueOnce(new Error("supplemental request failed"));
    recordConfirmedPositionRemovals(mockQueryClient, "chain-1", "g1owner", "tx", [removed as never]);
    markPositionRemovalsIndexed(mockQueryClient, "chain-1", "g1owner", "tx");
    const { result } = renderHook(() => useGetPositionsByAddress(
      { address: "g1owner", page: 1, limit: 1, withClosed: false },
      { refetchInterval: false },
    ), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ positions: [retained], totalCount: 3 });
    expect(mockQueryClient.getQueryData(confirmedPositionRemovalsKey("chain-1", "g1owner"))).toHaveLength(1);
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.data).toEqual({ positions: [retained], totalCount: 2 }));
    expect(mockQueryClient.getQueryData(confirmedPositionRemovalsKey("chain-1", "g1owner"))).toHaveLength(1);

    serverRows = [retained, another];
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(mockQueryClient.getQueryData(confirmedPositionRemovalsKey("chain-1", "g1owner"))).toEqual([]));
    expect(result.current.data?.totalCount).toBe(2);
  });

  it("does not hide a position when the removal fails on chain", async () => {
    const failedPosition = { ...position, lpTokenId: "165", liquidity: 10n, closed: false };
    mockGetPositionsByAddress.mockResolvedValue({ positions: [failedPosition], totalCount: 1 });
    events = new TransactionEventStore({ get: async () => ({
      data: { result: { height: "41", tx_result: { ResponseBase: { Error: "failed" } } } },
    }) });
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={mockQueryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useGetPositionsByAddress({ address: "g1owner", poolPath, withClosed: false }, { refetchInterval: false }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data?.positions).toHaveLength(1));
    render(<RemovePositionModalContainer
      broadcast={mockBroadcastHandler}
      selectedPositions={[failedPosition as never]}
      allPosition={[failedPosition as never]}
      positionLiquidities={{ "165": BigNumber(10) }}
      refetchPositions={jest.fn()}
    />);
    fireEvent.click(screen.getByText("remove"));
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    await act(async () => { await events.updatePendingEvents(); await events.emitAllEvents(41); });
    expect(result.current.data?.positions.map(item => item.lpTokenId)).toEqual(["165"]);
    expect(mockQueryClient.getQueryData([QUERY_KEY.confirmedPositionRemovals, "chain-1", "g1owner"])).toEqual([]);
  });

  it("keeps a position visible when the confirmed request removes only part of its liquidity", async () => {
    const partialPosition = { ...position, lpTokenId: "165", liquidity: 10n, closed: false };
    mockGetPositionsByAddress.mockResolvedValue({ positions: [partialPosition], totalCount: 1 });
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={mockQueryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useGetPositionsByAddress({ address: "g1owner", poolPath, withClosed: false }, { refetchInterval: false }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data?.positions).toHaveLength(1));
    render(<RemovePositionModalContainer
      broadcast={mockBroadcastHandler}
      selectedPositions={[partialPosition as never]}
      allPosition={[partialPosition as never]}
      positionLiquidities={{ "165": BigNumber(9) }}
      refetchPositions={jest.fn()}
    />);
    fireEvent.click(screen.getByText("remove"));
    await waitFor(() => expect(mockEnqueueEvent).toHaveBeenCalledTimes(1));
    await act(async () => { await events.updatePendingEvents(); });
    expect(result.current.data?.positions.map(item => item.lpTokenId)).toEqual(["165"]);
    expect(mockQueryClient.getQueryData([QUERY_KEY.confirmedPositionRemovals, "chain-1", "g1owner"])).toEqual([]);
  });
});
