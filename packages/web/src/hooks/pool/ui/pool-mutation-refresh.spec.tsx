import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import React from "react";

import { TransactionEventStore } from "@common/modules/event-store/transaction-event-store";
import { EventStatus } from "@common/modules/event-store/types";
import { RANGE_STATUS_OPTION } from "@constants/option.constant";
import { initialPool } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import RemovePositionModalContainer from "@layouts/pool/pool-remove/containers/remove-position-modal-container/RemovePositionModalContainer";
import { useDecreasePositionModal } from "./use-decrease-position-modal";
import { useIncreasePositionModal } from "./use-increase-position-modal";
import { usePoolAddLiquidityConfirmModal } from "./use-pool-add-liquidity-confirm-modal";

const mockSetModalContent = jest.fn();
const mockEnqueueEvent = jest.fn();
const mockUpdateBalances = jest.fn();
const mockCreate = jest.fn();
const mockAdd = jest.fn();
const mockIncrease = jest.fn();
const mockDecrease = jest.fn();
const mockRemove = jest.fn();
let mockQueryClient: QueryClient;
let mockWalletType: "ADENA" | "SOCIAL_WALLET";

jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQueryClient: () => mockQueryClient,
}));
jest.mock("jotai", () => ({
  useAtom: (key: string) => key === "modalContent" ? [null, mockSetModalContent] : [false, jest.fn()],
}));
jest.mock("@states/index", () => ({ CommonState: { openedModal: "openedModal", modalContent: "modalContent" } }));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "g1owner" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ back: jest.fn(), push: jest.fn(), pathname: "/earn/add", asPath: "/remove" }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    broadcastLoading: jest.fn(), broadcastRejected: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: () => ({}) }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ removeReferrerFromLocalStorage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: mockEnqueueEvent }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { increaseLiquidity: mockIncrease, decreaseLiquidity: mockDecrease, removeLiquidity: mockRemove },
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ tokens: [], isFetched: true, displayBalanceMap: {}, updateBalances: mockUpdateBalances }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    account: { address: "g1owner" }, currentChainId: "chain-1", walletClient: { getWalletType: () => mockWalletType },
  }),
}));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({ pooledTokenInfos: [{ token: mockTokenA, amount: "1" }, { token: mockTokenB, amount: "1" }] }),
}));
jest.mock("@query/pools", () => ({
  useGetPoolCreationFee: () => ({ data: "0", refetch: jest.fn() }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-modal/PoolAddConfirmModal", () => () => null);
jest.mock("@layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer", () => () => null);
jest.mock("@layouts/pool/pool-decrease-liquidity/containers/decrease-position-modal-container/DecreasePositionModalContainer", () => () => null);
jest.mock("@layouts/pool/pool-remove/components/remove-position-modal/RemovePositionModal", () => ({ onSubmit }: { onSubmit: () => void }) => (
  <button onClick={onSubmit}>remove</button>
));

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
    mockEnqueueEvent.mockReset().mockImplementation((options: {
      txHash: string;
      onUpdate: (status: EventStatus, data: string[] | null) => Promise<void>;
      onEmit: (status: EventStatus) => Promise<void>;
    }) => events.addEvent(options.txHash, event => options.onUpdate(event.status, event.data), event => options.onEmit(event.status)));
    mockSetModalContent.mockReset();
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
      const rpc = [QUERY_KEY.poolLiquidity, poolPath];
      const price = [QUERY_KEY.poolSqrtPriceX96, poolPath];
      const indexed = [QUERY_KEY.poolFromDb, poolPath];
      const positions = [QUERY_KEY.positions, "chain-1", "g1owner", poolPath, 2, 10, true];
      const rewards = [QUERY_KEY.positionRewards, "chain-1", "g1owner", poolPath];
      const other = [QUERY_KEY.poolLiquidity, secondPool];
      const unrelated = [QUERY_KEY.poolLiquidity, "token-a:token-b:10000"];
      const secondIndexed = [QUERY_KEY.poolFromDb, secondPool];
      [rpc, price, indexed, positions, rewards, other, unrelated, secondIndexed].forEach(key =>
        mockQueryClient.setQueryData(key, "before"),
      );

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
          tokenAAmountInput: amountA, tokenBAmountInput: amountB, slippage: 0.5, swapFeeTier: "FEE_3000",
          minPriceStr: "0.9", maxPriceStr: "1.1", rangeStatus: RANGE_STATUS_OPTION.IN,
          isDepositTokenA: true, isDepositTokenB: true, refetchPositions: jest.fn(),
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
          selectedPositions={[position as never, { ...position, id: 2, poolPath: secondPool } as never]}
          allPosition={[position as never, { ...position, id: 2, poolPath: secondPool } as never]}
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
});
