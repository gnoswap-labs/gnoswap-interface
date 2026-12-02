import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { Provider, useAtomValue } from "jotai";
import { ReactElement, ReactNode } from "react";

import { useIncreaseHandle } from "@hooks/pool/data/use-increase-handle";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { initialDetailPool } from "@models/pool/pool-detail-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { QUERY_KEY } from "@query/query-keys";
import { CommonState } from "@states/index";
import { encryptId } from "@utils/common";
import { useIncreasePositionModal } from "./use-increase-position-modal";
import { usePoolAddLiquidityConfirmModal } from "./use-pool-add-liquidity-confirm-modal";

const mockPoolRepository = {
  getPoolDetailByPoolPath: jest.fn(),
  getPoolLiquidity: jest.fn(),
  getPoolSqrtPriceX96: jest.fn(),
};
const mockIncreaseLiquidity = jest.fn();
const mockAddLiquidity = jest.fn();
const mockCreatePool = jest.fn();
const mockRefetchCreationFee = jest.fn();
const mockBroadcast = jest.fn();
const mockBroadcastLoading = jest.fn();
const mockBroadcastError = jest.fn();
const mockOpenTransactionModal = jest.fn();
const mockRouterBack = jest.fn();
let mockCloseTransactionModal: (() => void) | undefined;

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    poolRepository: mockPoolRepository,
    positionRepository: { increaseLiquidity: mockIncreaseLiquidity },
  }),
}));
jest.mock("next/router", () => ({ useRouter: () => ({ pathname: "/earn/pool/add" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({
    pathname: "/earn/pool/add",
    back: mockRouterBack,
    getPoolPath: () => poolPath,
    getPositionId: () => selectedPosition.lpTokenId,
  }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({
  usePositionData: () => ({ positions: [selectedPosition] }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/pool/data/use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetPoolCreationFee: () => ({ data: 0n, refetch: mockRefetchCreationFee }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "g1test" }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ removeReferrerFromLocalStorage: jest.fn() }) }));
jest.mock("@hooks/common/use-invalidate-queries", () => ({
  useInvalidateQueries: () => ({ invalidateQueryKey: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: (props?: { closeCallback?: () => void }) => {
    if (props?.closeCallback) mockCloseTransactionModal = props.closeCallback;
    return { openModal: mockOpenTransactionModal };
  },
}));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: () => "Transaction pending" }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    broadcastLoading: mockBroadcastLoading,
    broadcastSuccess: mockBroadcast,
    broadcastRejected: mockBroadcast,
    broadcastError: mockBroadcastError,
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ currentChainId: "test", walletClient: { getWalletType: () => "ADENA" } }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [],
    isFetched: true,
    displayBalanceMap: { [tokenA.path]: "100", [tokenB.path]: "100" },
    updateBalances: jest.fn(),
  }),
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-confirm-modal/PoolAddConfirmModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock(
  "@layouts/pool/pool-increase-liquidity/containers/increase-position-modal-container/IncreasePositionModalContainer",
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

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
const tokenB: TokenModel = { ...tokenA, path: "gno.land/r/test/token_b", symbol: "B", priceID: "token_b" };
const poolPath = `${tokenA.path}:${tokenB.path}:3000`;
const pool = { ...initialDetailPool, tokenA, tokenB, fee: "3000", price: 1, currentTick: 0 };
const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, poolPath];
const Q96 = 2n ** 96n;
const selectedPosition: PoolPositionModel = {
  id: 1,
  lpTokenId: "1",
  poolPath,
  pool,
  feeTier: "FEE_3000",
  staked: false,
  owner: "g1test",
  tickLower: -10000,
  tickUpper: 10000,
  liquidity: 1000n,
  tokenABalance: "0",
  tokenBBalance: "0",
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
};

function amountInput(token: TokenModel): TokenAmountInputModel {
  return {
    token,
    amount: "1",
    balance: "100",
    usdValue: "0",
    changeAmount: jest.fn(),
    delegateButtonState: "DELEGATE",
    delegateButtonText: "Delegate",
    isAvailableDelegate: true,
  };
}
const tokenAAmountInput = amountInput(tokenA);
const tokenBAmountInput = amountInput(tokenB);

describe.each(["add", "increase"] as const)("%s liquidity confirmation freshness", kind => {
  let client: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
    client.setQueryData([QUERY_KEY.poolFromDb, encryptId(poolPath)], pool);
    client.setQueryData([QUERY_KEY.poolLiquidity, poolPath], 1000n);
    client.setQueryData(sqrtPriceKey, Q96);
    mockIncreaseLiquidity.mockResolvedValue(null);
    mockAddLiquidity.mockResolvedValue(null);
    mockCreatePool.mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    client.clear();
  });

  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <Provider>{children}</Provider>
      </QueryClientProvider>
    );
  }

  async function openConfirmation(editedSide: "A" | "B" = "A") {
    const view = renderHook(
      () => {
        const selectPool = useSelectPool({ tokenA, tokenB, feeTier: "FEE_3000" });
        const { openAddPositionModal } = usePoolAddLiquidityConfirmModal({
          tokenA,
          tokenB,
          tokenAAmountInput,
          tokenBAmountInput,
          selectPool,
          swapFeeTier: "FEE_3000",
          slippage: 0.5,
          createPool: mockCreatePool,
          addLiquidity: mockAddLiquidity,
        });
        const increase = useIncreaseHandle();
        const { openModal } = useIncreasePositionModal({
          selectedPosition: increase.selectedPosition,
          tokenA: increase.tokenA,
          tokenB: increase.tokenB,
          tokenAAmountInput: increase.tokenAAmountInput,
          tokenBAmountInput: increase.tokenBAmountInput,
          quotedPoolState: increase.buttonType === "INCREASE_LIQUIDITY" ? increase.quotedPoolState : null,
          swapFeeTier: "FEE_3000",
          slippage: 0.5,
          minPriceStr: increase.minPriceStr,
          maxPriceStr: increase.maxPriceStr,
          rangeStatus: increase.rangeStatus,
          isDepositTokenA: increase.isDepositTokenA,
          isDepositTokenB: increase.isDepositTokenB,
          refetchPositions: jest.fn(),
        });
        return {
          selectPool,
          increase,
          open: kind === "add" ? openAddPositionModal : openModal,
          modal: useAtomValue(CommonState.modalContent),
          opened: useAtomValue(CommonState.openedModal),
        };
      },
      { wrapper },
    );
    await waitFor(() => expect(view.result.current.selectPool.renderState()).toBe("DONE"));
    act(() => {
      view.result.current.selectPool.setMinPosition(0.5);
      view.result.current.selectPool.setMaxPosition(2);
    });
    if (kind === "increase") {
      await waitFor(() => expect(view.result.current.increase.loading).toBe(false));
      act(() => {
        const increase = view.result.current.increase;
        if (editedSide === "A") increase.changeTokenAAmount("1");
        else increase.changeTokenBAmount("1");
      });
      await waitFor(() => expect(view.result.current.increase.buttonType).toBe("INCREASE_LIQUIDITY"));
    }
    act(() => view.result.current.open());
    expect(view.result.current.opened).toBe(true);
    const modal = view.result.current.modal as ReactElement<{ confirm: () => void | Promise<boolean> }>;
    return { ...view, confirm: modal.props.confirm };
  }

  function expectStaleQuoteRejected(view: { result: { current: { opened: boolean; modal: ReactNode } } }) {
    expect(mockAddLiquidity).not.toHaveBeenCalled();
    expect(mockIncreaseLiquidity).not.toHaveBeenCalled();
    expect(mockBroadcastLoading).not.toHaveBeenCalled();
    if (kind === "add") {
      expect(view.result.current.opened).toBe(true);
      const notice = view.result.current.modal as ReactElement<{
        data: { title: string; description: string };
        close: () => void;
      }>;
      expect(notice.props.data).toMatchObject({
        status: "error",
        title: BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED.title,
        description: BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED.description,
      });
      expect(mockBroadcastError).not.toHaveBeenCalled();
      expect(mockOpenTransactionModal).not.toHaveBeenCalled();
      act(() => notice.props.close());
      expect(view.result.current.opened).toBe(false);
    } else {
      expect(view.result.current.opened).toBe(false);
      expect(mockBroadcastError).toHaveBeenCalledTimes(1);
      expect(mockBroadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED);
      expect(mockOpenTransactionModal).toHaveBeenCalledTimes(1);
    }
  }

  it("rejects a saved modal callback after the pool is invalidated and tells the user", async () => {
    const view = await openConfirmation();
    await act(async () => {
      await client.invalidateQueries({ queryKey: sqrtPriceKey, exact: true, refetchType: "none" });
      await view.confirm();
    });
    expectStaleQuoteRejected(view);
  });

  it("rejects the old quote even after a changed pool has finished refreshing and tells the user", async () => {
    const view = await openConfirmation();
    act(() => client.setQueryData(sqrtPriceKey, 2n * Q96));
    await act(async () => {
      await view.confirm();
    });
    expectStaleQuoteRejected(view);

    if (kind === "increase") {
      // Dismissing the notice keeps the user on the page, while a later confirmation modal still navigates back.
      act(() => mockCloseTransactionModal?.());
      expect(mockRouterBack).not.toHaveBeenCalled();
      act(() => mockCloseTransactionModal?.());
      expect(mockRouterBack).toHaveBeenCalledTimes(1);
    }
  });

  it("submits a fresh unchanged quote while a background refetch is in flight", async () => {
    const view = await openConfirmation();
    let finishRefetch!: (sqrtPriceX96: bigint) => void;
    mockPoolRepository.getPoolSqrtPriceX96.mockReturnValueOnce(
      new Promise<bigint>(resolve => {
        finishRefetch = resolve;
      }),
    );
    let refetch!: Promise<void>;
    act(() => {
      refetch = client.refetchQueries({ queryKey: sqrtPriceKey, exact: true });
    });
    expect(client.getQueryState(sqrtPriceKey)?.fetchStatus).toBe("fetching");

    await act(async () => {
      await view.confirm();
    });

    if (kind === "add") {
      expect(mockAddLiquidity).toHaveBeenCalledTimes(1);
    } else {
      expect(mockIncreaseLiquidity).toHaveBeenCalledTimes(1);
    }
    expect(mockBroadcastError).not.toHaveBeenCalled();
    expect(mockOpenTransactionModal).not.toHaveBeenCalled();

    await act(async () => {
      finishRefetch(Q96);
      await refetch;
    });
  });

  it("submits a quote whose pool state remains current", async () => {
    const view = await openConfirmation();
    await act(async () => {
      await view.confirm();
    });
    if (kind === "add") {
      expect(mockAddLiquidity).toHaveBeenCalledWith(expect.objectContaining({ tokenAAmount: "1", tokenBAmount: "1" }));
    } else {
      expect(mockIncreaseLiquidity).toHaveBeenCalledWith(
        expect.objectContaining({
          lpTokenId: "1",
          tokenAAmount: 1,
          tokenBAmount: Number(view.result.current.increase.tokenBAmountInput.amount),
        }),
      );
    }
  });

  if (kind === "increase") {
    it("keeps the increase form and the edited input when the pool read fails", async () => {
      const view = await openConfirmation("B");
      mockPoolRepository.getPoolSqrtPriceX96.mockRejectedValueOnce(new Error("pool read failed"));
      await act(async () => {
        await client.refetchQueries({ queryKey: sqrtPriceKey, exact: true });
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
      await waitFor(() => {
        const increase = view.result.current.increase;
        expect(increase.loading).toBe(false);
        expect(increase.tokenAAmountInput.amount).toBe("0");
        expect(increase.tokenBAmountInput.amount).toBe("1");
        expect(increase.buttonType).toBe("ENTER_AMOUNT");
      });
      act(() => view.result.current.open());
      expect(view.result.current.opened).toBe(false);
    });

    it.each(["A", "B"] as const)("reopens a fresh %s-side quote without another edit", async side => {
      const view = await openConfirmation(side);
      const opposite = side === "A" ? "B" : "A";
      const previousPair = Number(view.result.current.increase[`token${opposite}AmountInput`].amount);

      await act(async () => {
        client.setQueryData(sqrtPriceKey, (Q96 * 9n) / 8n);
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
      act(() => mockCloseTransactionModal?.());
      expect(mockRouterBack).not.toHaveBeenCalled();

      await waitFor(() => {
        const paired = Number(view.result.current.increase[`token${opposite}AmountInput`].amount);
        if (side === "A") expect(paired).toBeGreaterThan(previousPair);
        else expect(paired).toBeLessThan(previousPair);
        expect(view.result.current.increase.buttonType).toBe("INCREASE_LIQUIDITY");
      });
      expect(view.result.current.increase[`token${side}AmountInput`].amount).toBe("1");
      const a = view.result.current.increase.tokenAAmountInput.amount;
      const b = view.result.current.increase.tokenBAmountInput.amount;

      act(() => view.result.current.open());
      const modal = view.result.current.modal as ReactElement<{
        amountInfo: { tokenA: { amount: string }; tokenB: { amount: string } };
        confirm: () => Promise<boolean>;
      }>;
      expect(modal.props.amountInfo).toMatchObject({ tokenA: { amount: a }, tokenB: { amount: b } });
      await act(async () => {
        await modal.props.confirm();
      });
      expect(mockIncreaseLiquidity).toHaveBeenCalledTimes(1);
      expect(mockIncreaseLiquidity).toHaveBeenCalledWith(
        expect.objectContaining({ tokenAAmount: Number(a), tokenBAmount: Number(b) }),
      );
    });
  }
});
