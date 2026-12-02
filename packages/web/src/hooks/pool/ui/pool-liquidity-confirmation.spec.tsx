import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider, useAtomValue } from "jotai";
import { ReactElement, ReactNode } from "react";

import type { WalletClient } from "@common/clients/wallet-client";
import type { AccountModel } from "@models/account/account-model";
import { useIncreaseHandle } from "@hooks/pool/data/use-increase-handle";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { initialDetailPool } from "@models/pool/pool-detail-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { DexEvent } from "@repositories/common";
import { QUERY_KEY } from "@query/query-keys";
import { CommonState, WalletState } from "@states/index";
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
const mockGetMessage = jest.fn(() => "Transaction pending");
const mockBroadcast = jest.fn();
const mockBroadcastLoading = jest.fn();
const mockBroadcastError = jest.fn();
const mockRouterBack = jest.fn();
const mockWalletClient = { getWalletType: () => "ADENA" } as WalletClient;
let mockAccount = { address: "g1test", chainId: "test" };
let mockBalances: Record<string, string | null> = {};

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    currentChainId: mockAccount.chainId,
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
jest.mock("@hooks/pool/data/use-managed-position", () => ({
  useManagedPosition: () => ({ selectedPosition, status: "ready", refetch: jest.fn() }),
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
  useGetPoolCreationFee: () => ({ data: "0", refetch: mockRefetchCreationFee }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "g1test" }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ removeReferrerFromLocalStorage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: mockGetMessage }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    beginBroadcast: () => ({
      broadcastLoading: mockBroadcastLoading,
      broadcastSuccess: mockBroadcast,
      broadcastRejected: mockBroadcast,
      broadcastError: mockBroadcastError,
    }),
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    account: mockAccount,
    connected: true,
    currentChainId: mockAccount.chainId,
    isSwitchNetwork: false,
    walletClient: mockWalletClient,
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({
    tokens: [tokenA, tokenB],
    isFetched: true,
    displayBalanceMap: { [tokenA.priceID]: 100, [tokenB.priceID]: 100 },
    displayBalanceStringMap: mockBalances,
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
const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, poolPath, "test"];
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
  let store = createStore();

  beforeEach(() => {
    jest.clearAllMocks();
    mockAccount = { address: "g1test", chainId: "test" };
    mockBalances = { [tokenA.priceID]: "100", [tokenB.priceID]: "100" };
    store = createStore();
    store.set(WalletState.account, mockAccount as AccountModel);
    store.set(WalletState.client, mockWalletClient);
    mockPoolRepository.getPoolDetailByPoolPath.mockReset().mockResolvedValue(pool);
    mockPoolRepository.getPoolLiquidity.mockReset().mockResolvedValue(1000n);
    mockPoolRepository.getPoolSqrtPriceX96.mockReset().mockResolvedValue(Q96);
    client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
    client.setQueryData([QUERY_KEY.poolFromDb, encryptId(poolPath)], pool);
    client.setQueryData([QUERY_KEY.poolLiquidity, poolPath, "test"], 1000n);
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
        <Provider store={store}>{children}</Provider>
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
    const modal = view.result.current.modal as ReactElement<{ confirm: () => void }>;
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
      expect(mockBroadcast).not.toHaveBeenCalled();
      act(() => notice.props.close());
      expect(view.result.current.opened).toBe(false);
    } else {
      expect(view.result.current.opened).toBe(false);
      expect(mockBroadcastError).toHaveBeenCalledTimes(1);
      expect(mockBroadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED);
    }
  }

  if (kind === "increase") {
    it("submits the exact LP token ID from the selected position", async () => {
      const id = "9007199254740993";
      const previousId = selectedPosition.lpTokenId;
      selectedPosition.lpTokenId = id;
      try {
        const view = await openConfirmation();
        await act(async () => { await view.confirm(); });
        expect(mockIncreaseLiquidity).toHaveBeenCalledWith(expect.objectContaining({ lpTokenId: id }));
      } finally {
        selectedPosition.lpTokenId = previousId;
      }
    });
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
      act(() => mockBroadcastError.mock.lastCall?.[1]?.());
      expect(mockRouterBack).not.toHaveBeenCalled();
      mockIncreaseLiquidity.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
      await waitFor(() => expect(view.result.current.increase.buttonType).toBe("INCREASE_LIQUIDITY"));
      act(() => view.result.current.open());
      const modal = view.result.current.modal as ReactElement<{ confirm: () => Promise<void> }>;
      await act(async () => {
        await modal.props.confirm();
      });
      expect(mockGetMessage).toHaveBeenCalledWith(
        DexEvent.ADD,
        "success",
        { tokenASymbol: "A", tokenBSymbol: "B", tokenAAmount: "1", tokenBAmount: "0.999999" },
        "hash",
      );
      act(() => mockBroadcast.mock.lastCall[1]());
      expect(mockRouterBack).toHaveBeenCalledTimes(1);
    }
  });

  it.each(["pool", "liquidity", "sqrtPrice"] as const)(
    "blocks a %s change that has not yet been polled",
    async changed => {
      const view = await openConfirmation();
      if (changed === "pool") mockPoolRepository.getPoolDetailByPoolPath.mockResolvedValueOnce({ ...pool, price: 2 });
      if (changed === "liquidity") mockPoolRepository.getPoolLiquidity.mockResolvedValueOnce(2000n);
      if (changed === "sqrtPrice") mockPoolRepository.getPoolSqrtPriceX96.mockResolvedValueOnce(2n * Q96);

      await act(async () => {
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
    },
  );

  it.each(["pool", "liquidity", "sqrtPrice"] as const)(
    "blocks when the submit-time %s read fails",
    async failed => {
      const view = await openConfirmation();
      const read = failed === "pool"
        ? mockPoolRepository.getPoolDetailByPoolPath
        : failed === "liquidity"
          ? mockPoolRepository.getPoolLiquidity
          : mockPoolRepository.getPoolSqrtPriceX96;
      read.mockRejectedValueOnce(new Error("pool read failed"));

      await act(async () => {
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
    },
  );

  it("allows only one confirmation while the fresh read and transaction are in flight", async () => {
    const view = await openConfirmation();
    let finishRead!: (value: bigint) => void;
    let finishTransaction!: (value: null) => void;
    mockPoolRepository.getPoolSqrtPriceX96.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    const submit = kind === "add" ? mockAddLiquidity : mockIncreaseLiquidity;
    submit.mockReturnValueOnce(new Promise(resolve => { finishTransaction = resolve; }));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = Promise.resolve(view.confirm());
      second = Promise.resolve(view.confirm());
    });
    expect(submit).not.toHaveBeenCalled();
    await act(async () => {
      finishRead(Q96);
      await second;
    });
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    act(() => { void view.confirm(); });
    expect(submit).toHaveBeenCalledTimes(1);
    await act(async () => {
      finishTransaction(null);
      await first;
    });
  });

  it.each(["close", "replace"] as const)("abandons a pending confirmation after %s", async action => {
    const view = await openConfirmation();
    let finishRead!: (value: bigint) => void;
    mockPoolRepository.getPoolSqrtPriceX96.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    let confirmation!: Promise<unknown>;
    act(() => { confirmation = Promise.resolve(view.confirm()); });

    const replacement = action === "replace" ? <div>Another dialog</div> : null;
    act(() => {
      if (action === "close") store.set(CommonState.openedModal, false);
      store.set(CommonState.modalContent, replacement);
    });
    await act(async () => {
      // A current quote must not submit after close; a stale quote must not replace another dialog.
      finishRead(action === "close" ? Q96 : 2n * Q96);
      await confirmation;
    });

    expect(mockAddLiquidity).not.toHaveBeenCalled();
    expect(mockIncreaseLiquidity).not.toHaveBeenCalled();
    expect(mockBroadcastLoading).not.toHaveBeenCalled();
    expect(mockBroadcastError).not.toHaveBeenCalled();
    expect(mockBroadcast).not.toHaveBeenCalled();
    expect(view.result.current.modal).toBe(replacement);
    expect(view.result.current.opened).toBe(action === "replace");
  });

  it.each(["account", "chain", "balance", "balance cache"] as const)(
    "rechecks %s after the submit-time pool reads",
    async changed => {
      const view = await openConfirmation();
      let finishRead!: (value: bigint) => void;
      mockPoolRepository.getPoolSqrtPriceX96.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
      let confirmation!: Promise<unknown>;
      act(() => { confirmation = Promise.resolve(view.confirm()); });

      if (changed === "balance") {
        mockBalances = { [tokenA.priceID]: "0", [tokenB.priceID]: "0" };
        view.rerender();
      } else if (changed === "account" || changed === "chain") {
        mockAccount = changed === "account"
          ? { address: "g1other", chainId: "test" }
          : { address: "g1test", chainId: "other" };
        act(() => store.set(WalletState.account, mockAccount as AccountModel));
        view.rerender();
      }
      await act(async () => {
        if (changed === "balance cache") {
          client.setQueryData([QUERY_KEY.tokenBalancesByAddress, mockAccount.address, mockAccount.chainId], {
            data: [{ path: tokenA.path, amount: "0" }],
          });
        }
        finishRead(Q96);
        await confirmation;
      });
      expect(mockAddLiquidity).not.toHaveBeenCalled();
      expect(mockIncreaseLiquidity).not.toHaveBeenCalled();
    },
  );

  it("refetches instead of trusting a background read that started before confirmation", async () => {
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

    expect(kind === "add" ? mockAddLiquidity : mockIncreaseLiquidity).toHaveBeenCalledTimes(1);
    expect(mockBroadcastError).not.toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED);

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
          tokenAAmount: "1",
          tokenBAmount: view.result.current.increase.tokenBAmountInput.amount,
        }),
      );
    }
  });

  if (kind === "increase") {
    it.each(["pool", "liquidity", "sqrtPrice"] as const)(
      "shows the form if the initial %s read fails",
      async failed => {
        const queries = {
          pool: { key: [QUERY_KEY.poolFromDb, encryptId(poolPath)], read: mockPoolRepository.getPoolDetailByPoolPath },
          liquidity: { key: [QUERY_KEY.poolLiquidity, poolPath, "test"], read: mockPoolRepository.getPoolLiquidity },
          sqrtPrice: { key: sqrtPriceKey, read: mockPoolRepository.getPoolSqrtPriceX96 },
        };
        const { key, read } = queries[failed];
        client.removeQueries({ queryKey: key, exact: true });
        read.mockRejectedValueOnce(new Error("pool read failed"));

        const view = renderHook(() => useIncreaseHandle(), { wrapper });
        await waitFor(() => {
          expect(client.getQueryState(key)?.status).toBe("error");
          const increase = view.result.current;
          expect(increase.loading).toBe(false);
          expect(increase.isDepositTokenA).toBe(true);
          expect(increase.isDepositTokenB).toBe(true);
          expect(increase.quotedPoolState).toBeNull();
          expect(increase.buttonType).toBe("ENTER_AMOUNT");
        });
      },
    );

    it.each([
      ["pool", "A"],
      ["pool", "B"],
      ["liquidity", "A"],
      ["liquidity", "B"],
      ["sqrtPrice", "A"],
      ["sqrtPrice", "B"],
    ] as const)("keeps the form and edited input after a %s read failure on side %s", async (failed, side) => {
      const view = await openConfirmation(side);
      const queries = {
        pool: { key: [QUERY_KEY.poolFromDb, encryptId(poolPath)], read: mockPoolRepository.getPoolDetailByPoolPath },
        liquidity: { key: [QUERY_KEY.poolLiquidity, poolPath, "test"], read: mockPoolRepository.getPoolLiquidity },
        sqrtPrice: { key: sqrtPriceKey, read: mockPoolRepository.getPoolSqrtPriceX96 },
      };
      const { key, read } = queries[failed];
      const opposite = side === "A" ? "B" : "A";
      read.mockRejectedValueOnce(new Error("pool read failed"));
      await act(async () => {
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
      await waitFor(() => {
        const increase = view.result.current.increase;
        expect(increase.loading).toBe(false);
        expect(increase[`isDepositToken${side}`]).toBe(true);
        expect(increase[`token${opposite}AmountInput`].amount).toBe("0");
        expect(increase[`token${side}AmountInput`].amount).toBe("1");
        expect(increase.quotedPoolState).toBeNull();
        expect(increase.buttonType).toBe("ENTER_AMOUNT");
      });
      act(() => view.result.current.open());
      expect(view.result.current.opened).toBe(false);

      act(() => view.result.current.increase[`changeToken${side}Amount`]("2"));
      await act(async () => {
        await client.refetchQueries({ queryKey: key, exact: true });
      });
      await waitFor(() => {
        const increase = view.result.current.increase;
        expect(increase[`token${side}AmountInput`].amount).toBe("2");
        expect(Number(increase[`token${opposite}AmountInput`].amount)).toBeGreaterThan(0);
        expect(increase.buttonType).toBe("INCREASE_LIQUIDITY");
      });
    });

    it.each(["A", "B"] as const)("reopens a fresh %s-side quote without another edit", async side => {
      const view = await openConfirmation(side);
      const opposite = side === "A" ? "B" : "A";
      const previousPair = Number(view.result.current.increase[`token${opposite}AmountInput`].amount);

      await act(async () => {
        client.setQueryData(sqrtPriceKey, (Q96 * 9n) / 8n);
        mockPoolRepository.getPoolSqrtPriceX96.mockResolvedValue((Q96 * 9n) / 8n);
        await view.confirm();
      });
      expectStaleQuoteRejected(view);
      act(() => mockBroadcastError.mock.lastCall?.[1]?.());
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
        confirm: () => Promise<void>;
      }>;
      expect(modal.props.amountInfo).toMatchObject({ tokenA: { amount: a }, tokenB: { amount: b } });
      await act(async () => {
        await modal.props.confirm();
      });
      expect(mockIncreaseLiquidity).toHaveBeenCalledTimes(1);
      expect(mockIncreaseLiquidity).toHaveBeenCalledWith(
        expect.objectContaining({ tokenAAmount: a, tokenBAmount: b }),
      );
    });
  }
});
