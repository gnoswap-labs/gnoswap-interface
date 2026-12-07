import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { IncreaseState } from "@states/index";
import { tickToPrice } from "@utils/swap-utils";
import { IPooledTokenInfo, useDecreaseHandle } from "./use-decrease-handle";
import { ManagedPositionStatus } from "./use-managed-position";
import { useIncreaseHandle } from "./use-increase-handle";
import { useRepositionHandle } from "./use-reposition-handle";

jest.mock("@states/index", () => {
  const { atom } = jest.requireActual("jotai");
  return {
    IncreaseState: { selectedPosition: atom(null) },
    CommonState: jest.requireActual("@states/common"),
    WalletState: jest.requireActual("@states/wallet"),
  };
});
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({
    getPoolPath: () => mockPoolPath,
    getPositionId: () => mockPositionId,
    isReady: mockRouteReady,
    push: mockPush,
    back: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: mockPositionRepository, poolRepository: mockPoolRepository }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: mockAccount, loadingConnect: "done", availNetwork: true }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: mockAccount?.address }) }));
jest.mock("@hooks/common/use-slippage", () => ({ useSlippage: () => ({ slippage: 0.5, changeSlippage: jest.fn() }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ getNextReferralAddress: () => null }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ beginBroadcast: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ tokenPrices: {}, tokens: [], isFetched: true, updateBalances: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({
  useTokenAmountInput: () => {
    const [amount, changeAmount] = React.useState("0");
    return { amount, changeAmount, balance: "100", usdValue: "0" };
  },
}));
jest.mock("@hooks/pool/data/use-select-pool", () => ({ useSelectPool: () => mockSelectPool }));
jest.mock("@query/router", () => ({ useGetRoutes: () => ({ isLoading: false, isError: false }) }));

const poolPath = "token-a:token-b:3000";
const pool = {
  ...initialPool,
  poolPath,
  fee: "3000",
  price: 1,
  currentTick: 0,
  tickSpacing: 1,
  tokenA: { ...initialPool.tokenA, path: "token-a", priceID: "token-a", symbol: "A", displaySymbol: "A", decimals: 6 },
  tokenB: { ...initialPool.tokenB, path: "token-b", priceID: "token-b", symbol: "B", displaySymbol: "B", decimals: 18 },
};
const position = (id: string): PoolPositionModel => ({
  id: Number(id), lpTokenId: id, poolPath, pool, feeTier: "FEE_3000", owner: "g1owner", staked: false,
  tickLower: -100, tickUpper: 100, liquidity: 10000000000000n,
  tokenABalance: "196678919822", tokenBBalance: "1234567890000000000",
  unclaimedFeeAAmount: "1000000", unclaimedFeeBAmount: "2000000000000000000", positionUsdValue: "0",
  apr: "0", stakedAt: "", rewards: [], claimedRewards: [], closed: false, totalClaimedUsd: "0",
  usdValue: 0, tokenUri: "", totalDailyRewardsUsd: "0", stakedUsdValue: "0",
});
const mockSelectPool = {
  poolPath, feeTier: "FEE_3000", compareToken: pool.tokenA, currentPrice: 1, poolFromDb: pool,
  liquidity: 1000n, sqrtPriceX96: 2n ** 96n, tickSpacing: 1,
  minPrice: tickToPrice(-100), maxPrice: tickToPrice(100), selectedFullRange: false,
  depositRatio: null, feeBoost: null, isLoading: false, isChangeMinMax: false,
  setMinPosition: jest.fn(), setMaxPosition: jest.fn(), setCompareToken: jest.fn(), selectFullRange: jest.fn(),
  setIsChangeMinMax: jest.fn(), setFullRange: jest.fn(), resetRange: jest.fn(),
};
const mockPositionRepository = { getPositionById: jest.fn(), makeIncreaseLiquidityMessages: jest.fn() };
const mockPoolRepository = { getPoolDetailByPoolPath: jest.fn(), getPools: jest.fn() };
const mockPush = jest.fn();
let mockPoolPath: string | null;
let mockPositionId: string | null;
let mockAccount: { address: string; chainId: string } | null;
let mockRouteReady: boolean;
let client: QueryClient;

const paths = [
  ["decrease", useDecreaseHandle],
  ["increase", useIncreaseHandle],
  ["reposition", useRepositionHandle],
] as const;

beforeEach(() => {
  mockPoolPath = poolPath;
  mockPositionId = "21";
  mockAccount = { address: "g1owner", chainId: "chain-1" };
  mockRouteReady = true;
  mockPush.mockReset();
  mockPositionRepository.getPositionById.mockReset().mockImplementation(async (id: string) => position(id));
  mockPositionRepository.makeIncreaseLiquidityMessages.mockReset().mockResolvedValue([]);
  mockPoolRepository.getPoolDetailByPoolPath.mockReset().mockResolvedValue(pool);
  mockPoolRepository.getPools.mockReset().mockRejectedValue(new Error("list must not be used"));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
});
afterEach(() => client.clear());

interface ManagedScreen {
  positionStatus: ManagedPositionStatus;
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  pooledTokenInfos?: IPooledTokenInfo | null;
  selectedPosition?: PoolPositionModel | null;
  currentAmounts?: { amountA: string; amountB: string } | null;
  refetchPosition?: () => Promise<void>;
  refetchPositions?: () => Promise<void>;
}

function mount<T extends ManagedScreen>(hook: () => T, prior?: PoolPositionModel) {
  const store = createStore();
  if (prior) store.set(IncreaseState.selectedPosition, prior);
  return renderHook(hook, { wrapper: ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}><Provider store={store}>{children}</Provider></QueryClientProvider>
  ) });
}

describe.each(paths)("%s direct position path", (_name, hook) => {
  it.each([
    ["1", "direct", undefined],
    ["21", "direct", undefined],
    ["1", "card", "1"],
    ["21", "card", "21"],
    ["21", "stale card", "99"],
  ] as const)("loads position %s through %s", async (id, _source, previousId) => {
    mockPositionId = id;
    const view = mount<ManagedScreen>(hook, previousId ? position(previousId) : undefined);
    expect(view.result.current.positionStatus).toBe("loading");
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    expect(view.result.current.tokenA?.symbol).toBe("A");
    expect(view.result.current.tokenB?.symbol).toBe("B");
    expect(mockPositionRepository.getPositionById).toHaveBeenCalledWith(id);
    expect(mockPoolRepository.getPools).not.toHaveBeenCalled();
    if ("pooledTokenInfos" in view.result.current) {
      expect(view.result.current.pooledTokenInfos).toMatchObject({
        tokenABalance: "196678.919822", tokenBBalance: "1.23456789",
        tokenARemainingAmount: "98339.459911", tokenBRemainingAmount: "0.617283945",
        unClaimTokenAAmount: "1", unClaimTokenBAmount: "2",
      });
    } else if ("currentAmounts" in view.result.current) {
      expect(view.result.current.currentAmounts).toEqual({ amountA: "196678.919822", amountB: "1.23456789" });
      expect(view.result.current.selectedPosition?.lpTokenId).toBe(id);
    } else {
      expect(view.result.current.selectedPosition).toMatchObject({ lpTokenId: id, tokenABalance: "196678919822", tokenBBalance: "1234567890000000000" });
    }
    expect(mockPush).not.toHaveBeenCalled();
    view.unmount();
  });

  it("does not show or submit a previous position while the URL changes", async () => {
    let resolveNew!: (value: PoolPositionModel) => void;
    mockPositionRepository.getPositionById.mockImplementation((id: string) => id === "22"
      ? new Promise<PoolPositionModel>(resolve => { resolveNew = resolve; })
      : Promise.resolve(position(id)));
    const view = mount<ManagedScreen>(hook, position("99"));
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    mockPositionId = "22";
    view.rerender();
    expect(view.result.current.positionStatus).toBe("loading");
    expect(view.result.current.tokenA).toBeNull();
    await act(async () => resolveNew(position("22")));
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    if ("selectedPosition" in view.result.current) expect(view.result.current.selectedPosition?.lpTokenId).toBe("22");
    view.unmount();
  });

  it("distinguishes a missing ID, a foreign owner, and a different pool", async () => {
    mockPositionId = null;
    const view = mount<ManagedScreen>(hook, position("99"));
    expect(view.result.current.positionStatus).toBe("not-found");
    expect(view.result.current.tokenA).toBeNull();
    mockPositionId = "21";
    mockPositionRepository.getPositionById.mockResolvedValue({ ...position("21"), owner: "g1other" });
    view.rerender();
    await waitFor(() => expect(view.result.current.positionStatus).toBe("not-owner"));
    expect(view.result.current.tokenA).toBeNull();
    mockPositionId = "22";
    mockPositionRepository.getPositionById.mockResolvedValue({ ...position("22"), poolPath: "another-pool" });
    view.rerender();
    await waitFor(() => expect(view.result.current.positionStatus).toBe("wrong-pool"));
    expect(view.result.current.tokenA).toBeNull();
    view.unmount();
  });

  it("distinguishes a 404 from a failed request and can retry", async () => {
    mockPositionRepository.getPositionById.mockRejectedValueOnce(Object.assign(new Error("missing"), {
      isAxiosError: true, response: { status: 404 },
    })).mockRejectedValueOnce(new Error("network")).mockResolvedValue(position("21"));
    const view = mount<ManagedScreen>(hook);
    await waitFor(() => expect(view.result.current.positionStatus).toBe("not-found"));
    mockPositionId = "22";
    view.rerender();
    await waitFor(() => expect(view.result.current.positionStatus).toBe("error"));
    mockPositionRepository.getPositionById.mockResolvedValue(position("22"));
    const retry = view.result.current.refetchPosition ?? view.result.current.refetchPositions;
    if (!retry) throw new Error("No retry available");
    await act(async () => { await retry(); });
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    view.unmount();
  });

  it("loads a position in a pool beyond the first 100", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      ...pool, poolPath: `first-page-${index}`,
    }));
    mockPoolRepository.getPools.mockResolvedValue(firstPage);
    const view = mount<ManagedScreen>(hook);
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    expect(view.result.current.tokenA?.symbol).toBe("A");
    expect(mockPoolRepository.getPoolDetailByPoolPath).toHaveBeenCalledWith(poolPath);
    expect(mockPoolRepository.getPools).not.toHaveBeenCalled();
    view.unmount();
  });

  it("reports pool lookup failure and retries without treating the pool as absent", async () => {
    mockPoolRepository.getPoolDetailByPoolPath.mockRejectedValueOnce(new Error("pool request failed"));
    const view = mount<ManagedScreen>(hook);
    await waitFor(() => expect(view.result.current.positionStatus).toBe("error"));
    expect(view.result.current.tokenA).toBeNull();
    const retry = view.result.current.refetchPosition ?? view.result.current.refetchPositions;
    if (!retry) throw new Error("No retry available");
    await act(async () => { await retry(); });
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    view.unmount();
  });

  it("waits for route hydration before resolving a missing ID", async () => {
    mockPositionId = null;
    mockRouteReady = false;
    const view = mount<ManagedScreen>(hook);
    expect(view.result.current.positionStatus).toBe("loading");
    expect(mockPositionRepository.getPositionById).not.toHaveBeenCalled();
    mockPositionId = "21";
    mockRouteReady = true;
    view.rerender();
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    view.unmount();
  });

  it("rejects an account switch instead of using the previous owner's cached data", async () => {
    const view = mount<ManagedScreen>(hook, position("21"));
    await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
    mockAccount = { address: "g1other", chainId: "chain-1" };
    view.rerender();
    expect(view.result.current.positionStatus).toBe("not-owner");
    expect(view.result.current.tokenA).toBeNull();
    view.unmount();
  });
});

it("keeps the full position ID in an increase quote", async () => {
  const id = "9007199254740993";
  mockPositionId = id;
  const view = mount(useIncreaseHandle);
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  await act(async () => { await view.result.current.makeMaxAmountMessages("A")("1000000"); });
  expect(mockPositionRepository.makeIncreaseLiquidityMessages).toHaveBeenCalledWith(expect.objectContaining({
    lpTokenId: id,
    tokenAAmount: 1,
  }));
  view.unmount();
});

it("resets the decrease percentage on a new position", async () => {
  const view = mount(useDecreaseHandle);
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  act(() => view.result.current.setPercent(100));
  expect(view.result.current.pooledTokenInfos?.tokenARemainingAmount).toBe("0");
  mockPositionId = "22";
  view.rerender();
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  expect(view.result.current.percent).toBe(50);
  expect(view.result.current.pooledTokenInfos?.tokenARemainingAmount).toBe("98339.459911");
  view.unmount();
});

it("clears increase inputs when the URL target changes", async () => {
  const view = mount(useIncreaseHandle);
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  act(() => view.result.current.changeTokenAAmount("1"));
  expect(view.result.current.tokenAAmountInput.amount).toBe("1");
  mockPositionId = "22";
  view.rerender();
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  expect(view.result.current.tokenAAmountInput.amount).toBe("0");
  expect(view.result.current.tokenBAmountInput.amount).toBe("0");
  view.unmount();
});

it("reinitializes reposition range for a new URL target", async () => {
  mockSelectPool.setMinPosition.mockClear();
  mockSelectPool.setMaxPosition.mockClear();
  mockPositionRepository.getPositionById.mockImplementation(async (id: string) => ({
    ...position(id), ...(id === "22" ? { tickLower: -200, tickUpper: 200 } : {}),
  }));
  const view = mount(useRepositionHandle);
  await waitFor(() => expect(view.result.current.isLoadingPosition).toBe(false));
  mockPositionId = "22";
  view.rerender();
  await waitFor(() => expect(view.result.current.positionStatus).toBe("ready"));
  await waitFor(() => expect(view.result.current.isLoadingPosition).toBe(false));
  expect(mockSelectPool.setMinPosition).toHaveBeenLastCalledWith(tickToPrice(-200));
  expect(mockSelectPool.setMaxPosition).toHaveBeenLastCalledWith(tickToPrice(200));
  view.unmount();
});
