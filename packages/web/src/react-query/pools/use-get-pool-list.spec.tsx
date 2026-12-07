import { ThemeProvider } from "@emotion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { NetworkClient } from "@common/clients/network-client";
import SearchMenuModal from "@components/common/header/search-menu-modal/SearchMenuModal";
import HeaderContainer from "@containers/header-container/HeaderContainer";
import { QUERY_PARAMETER } from "@constants/page.constant";
import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { useIncentivizePool } from "@hooks/pool/data/use-incentivize-pool";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import IncentivizedPoolCardListContainer from "@layouts/earn/containers/incentivized-pool-card-list-container/IncentivizedPoolCardListContainer";
import PoolListContainer from "@layouts/earn/containers/pool-list-container/PoolListContainer";
import PoolIncentivizeSelectPool from "@layouts/pool/pool-incentivize/components/pool-incentivize/pool-incentivize-select-pool/PoolIncentivizeSelectPool";
import PoolIncentivizeContainer from "@layouts/pool/pool-incentivize/containers/pool-incentivize-container/PoolIncentivizeContainer";
import AvailableStakingPoolsContainer from "@layouts/pool/pool-stake/containers/available-staking-pools-container/AvailableStakingPoolsContainer";
import SwapLiquidityContainer from "@layouts/swap/containers/swap-liquidity-container/SwapLiquidityContainer";
import BestPoolsContainer from "@layouts/token-detail/containers/best-pools-container/BestPoolsContainer";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { initialPool, PoolModel } from "@models/pool/pool-model";
import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { useMakePoolPositions } from "@query/positions/use-make-pool-positions";
import { PoolRepositoryImpl } from "@repositories/pool/pool-repository-impl";
import { PoolResponse } from "@repositories/pool/response/pool-list-response";
import { PositionRepositoryImpl } from "@repositories/position/position-repository-impl";
import { CommonState, SwapState, TokenState } from "@states/index";
import { DEVICE_TYPE } from "@styles/media";
import { getTheme } from "@utils/theme-utils";
import { useGetPoolList } from "./use-get-pool-list";

const mockPools: PoolResponse[] = Array.from({ length: 101 }, (_, index) => {
  const symbol = index === 100 ? "LATEPOOL" : `TOKEN${index}`;
  const tokenA = { ...initialPool.tokenA, path: `test/${symbol}`, name: symbol, symbol, displaySymbol: symbol };
  const tokenB = { ...initialPool.tokenB, path: "test/QUOTE", name: "QUOTE", symbol: "QUOTE", displaySymbol: "QUOTE" };
  const poolPath = `${tokenA.path}:${tokenB.path}:3000`;
  return { ...initialPool, id: poolPath, poolPath, tokenA, tokenB, fee: "3000", tvl: "100", price: 1, apr: 0, totalApr: "5" };
});
const mockLastPool = mockPools[100];
const mockPosition = {
  lpTokenId: "101",
  poolPath: mockLastPool.poolPath,
  owner: "g1owner",
  staked: false,
  tickLower: "0",
  tickUpper: "10",
  liquidity: "1",
  tokenABalance: "123",
  tokenBBalance: "456",
  usdValue: "10",
  unclaimedFeeAAmount: "0",
  unclaimedFeeBAmount: "0",
  closed: false,
  totalClaimedUsd: "0",
  unclaimedFeeAUsd: "0",
  unclaimedFeeBUsd: "0",
  tokenUri: "",
};
const mockMovePage = jest.fn();
const mockRouter = { getTokenPath: () => mockLastPool.tokenA.path, movePageWithPoolPath: mockMovePage, movePage: jest.fn() };
const mockGetGnotPath = <T,>(token: T) => token;
let mockRepository: PoolRepositoryImpl;
let mockPositionRepository: PositionRepositoryImpl;

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: mockRepository, positionRepository: mockPositionRepository }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: mockGetGnotPath, wugnotPath: "wrapped", gnot: null }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => mockRouter }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({}) }));
jest.mock("@hooks/common/use-prefetch-navigation", () => ({ usePrefetchNavigation: () => ({ prefetch: jest.fn() }) }));
jest.mock("@hooks/common/useForceRefetchQuery", () => ({ useForceRefetchQuery: () => jest.fn() }));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: undefined }) }));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({ useConnectWalletModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({
  useTokenAmountInput: () => ({ amount: "0", balance: "0" }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ updateTokenPrices: jest.fn(), balances: {} }),
}));
jest.mock("@hooks/pool/ui/use-incentivize-pool-modal", () => ({
  useIncentivizePoolModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@layouts/pool/pool-incentivize/components/pool-incentivize/PoolIncentivize", () => ({
  __esModule: true,
  default: ({ pools, selectedPool, selectPool }: {
    pools: PoolModel[];
    selectedPool: PoolModel | null;
    selectPool: (poolId: string) => void;
  }) => (
    <PoolIncentivizeSelectPool
      selectedPool={selectedPool ? PoolMapper.toPoolSelectItemInfo(selectedPool) : null}
      pools={pools.map(PoolMapper.toPoolSelectItemInfo)}
      select={selectPool}
    />
  ),
}));
jest.mock("@hooks/pool/data/use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));
jest.mock("@components/common/pool-graph/PoolGraph", () => ({ __esModule: true, default: () => null }));
jest.mock("@query/address", () => ({ useGetAvgBlockTime: () => ({}) }));
jest.mock("@components/common/header/Header", () => ({
  __esModule: true,
  default: (props: React.ComponentProps<typeof SearchMenuModal> & { searchMenuToggle: boolean }) => (
    <>
      <button onClick={props.onSearchMenuToggle}>Open header search</button>
      {props.searchMenuToggle && <SearchMenuModal {...props} placeholder="header search" />}
    </>
  ),
}));
jest.mock("@query/token", () => ({
  useGetAllTokenPrices: () => ({ data: {} }),
  useGetChainInfo: () => ({ isLoading: false }),
  useGetTokens: () => ({ isLoading: false, isFetched: true, data: { tokens: [] } }),
  useGetToken: () => ({ data: mockLastPool.tokenA }),
  useGetTokenDetails: () => ({ data: { bestPools: [{ ...mockLastPool, tvlUsd: "100", apr: "5" }] }, isLoading: false }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@layouts/earn/components/pool-list/pool-list-table/pool-info/pool-info-lazy-chart/PoolInfoLazyChart", () => ({
  __esModule: true,
  default: () => null,
}));

const makeNetwork = () => {
  let failPage = 0;
  const get = jest.fn(async ({ url }: { url: string }) => {
    if (url.startsWith("/users/")) {
      return { status: 200, message: "Success", data: { data: { positions: [mockPosition], totalCount: 1 } } };
    }
    const query = new URL(url, "http://test").searchParams;
    const page = Number(query.get("page") ?? 1);
    const limit = Number(query.get("limit") ?? 100);
    if (page === failPage) throw new Error("page request failed");
    return { status: 200, message: "Success", data: { data: mockPools.slice((page - 1) * limit, page * limit) } };
  });
  return { network: { get } as unknown as NetworkClient, failOn: (page: number) => { failPage = page; } };
};

const makeWrapper = (device: DEVICE_TYPE = DEVICE_TYPE.WEB) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0, refetchOnWindowFocus: false } } });
  const store = createStore();
  store.set(CommonState.breakpoint, device);
  store.set(CommonState.currentWidth, device === DEVICE_TYPE.MOBILE ? 390 : 1440);
  store.set(SwapState.swap, { ...store.get(SwapState.swap), tokenA: mockLastPool.tokenA, tokenB: mockLastPool.tokenB });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <ThemeProvider theme={getTheme("dark")}>{children}</ThemeProvider>
      </QueryClientProvider>
    </Provider>
  );
  return { wrapper, client, store };
};

beforeEach(() => {
  mockMovePage.mockClear();
  const network = makeNetwork().network;
  mockRepository = new PoolRepositoryImpl(network, null, null);
  mockPositionRepository = new PositionRepositoryImpl(network, null, null);
});

it("retains a position API result joined to its pool beyond the first page", async () => {
  const { result } = renderHook(() => usePositionData({
    address: "g1owner",
    queryOption: { refetchInterval: false },
  }), { wrapper: makeWrapper().wrapper });

  await waitFor(() => expect(result.current.isFetchedPosition).toBe(true));
  expect(result.current.totalPositionCount).toBe(1);
  expect(result.current.availableStake).toBe(true);
  expect(result.current.positions).toEqual([expect.objectContaining({
    id: 101,
    tokenABalance: "123",
    pool: expect.objectContaining({ poolPath: mockLastPool.poolPath }),
  })]);
});

it("waits for every pool page before exposing inventory or joining positions", async () => {
  const { promise: pageReady, resolve: releasePage } = Promise.withResolvers<void>();
  const get = jest.fn(async ({ url }: { url: string }) => {
    const page = Number(new URL(url, "http://test").searchParams.get("page") ?? 1);
    if (page === 2) await pageReady;
    return {
      status: 200,
      message: "Success",
      data: { data: mockPools.slice((page - 1) * 100, page * 100) },
    };
  });
  mockRepository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  const { result } = renderHook(() => {
    const inventory = usePoolData();
    const joined = useMakePoolPositions([{ id: 101, poolPath: mockLastPool.poolPath } as PositionModel], inventory.pools, true, inventory.isFetchedPools);
    return { inventory, joined };
  }, { wrapper: makeWrapper().wrapper });

  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(result.current.inventory.isFetchedPools).toBe(false);
  expect(result.current.joined.isFetched).toBe(false);
  await act(async () => { releasePage(); });
  await waitFor(() => expect(result.current.joined.data[0]?.id).toBe(101));
});

it("does not mark a failed incentivized inventory as fetched", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { result } = renderHook(() => useIncentivizePool(), { wrapper: makeWrapper().wrapper });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.isFetched).toBe(false);
  expect(result.current.isError).toBe(true);
  log.mockRestore();
});

it("does not treat a failed later page as an empty inventory and keeps the last complete refresh", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { result } = renderHook(() => {
    const inventory = usePoolData();
    const query = useGetPoolList({ refetchInterval: false });
    const joined = useMakePoolPositions([{ id: 101, poolPath: mockLastPool.poolPath } as PositionModel], inventory.pools, true, inventory.isFetchedPools);
    return { inventory, query, joined };
  }, { wrapper: makeWrapper().wrapper });

  await waitFor(() => expect(result.current.query.isError).toBe(true));
  expect(result.current.query.data).toBeUndefined();
  expect(result.current.inventory.isFetchedPools).toBe(false);
  expect(result.current.joined.isFetched).toBe(false);

  network.failOn(0);
  await act(async () => { await result.current.query.refetch(); });
  await waitFor(() => expect(result.current.joined.data[0]?.id).toBe(101));

  network.failOn(2);
  await act(async () => { await result.current.query.refetch(); });
  await waitFor(() => expect(result.current.query.isError).toBe(true));
  expect(result.current.inventory.pools).toHaveLength(101);
  expect(result.current.joined.data[0].id).toBe(101);
  log.mockRestore();
});

it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("lists, searches, and opens the 101st pool on %s", async device => {
  const { container } = render(<PoolListContainer />, { wrapper: makeWrapper(device).wrapper });
  fireEvent.click(await screen.findByRole("button", { name: "6" }));
  expect(await screen.findByText("LATEPOOL/QUOTE")).toBeInTheDocument();
  if (device === DEVICE_TYPE.MOBILE) fireEvent.click(container.querySelector(".icon-wrap") as Element);
  fireEvent.change(screen.getByPlaceholderText("common:search"), { target: { value: "LATEPOOL" } });
  fireEvent.click(await screen.findByText("LATEPOOL/QUOTE"));
  expect(mockMovePage).toHaveBeenCalledWith("POOL", mockLastPool.poolPath);
});

it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("finds the 101st pool in header search on %s", async device => {
  render(<HeaderContainer />, { wrapper: makeWrapper(device).wrapper });
  fireEvent.click(screen.getByText("Open header search"));
  fireEvent.change(screen.getByPlaceholderText("header search"), { target: { value: "LATEPOOL" } });
  fireEvent.click(await screen.findByText("LATEPOOL/QUOTE"));
  expect(mockMovePage).toHaveBeenCalledWith("POOL", mockLastPool.poolPath);
});

it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("opens the 101st incentivized pool card on %s", async device => {
  const previousWidth = window.innerWidth;
  window.innerWidth = device === DEVICE_TYPE.MOBILE ? 390 : 1440;
  try {
    render(<IncentivizedPoolCardListContainer />, { wrapper: makeWrapper(device).wrapper });
    if (device === DEVICE_TYPE.WEB) fireEvent.click(await screen.findByText("Earn:viewmore"));
    fireEvent.click(await screen.findByText("LATEPOOL/QUOTE"));
    expect(mockMovePage).toHaveBeenCalledWith("POOL", mockLastPool.poolPath);
  } finally {
    window.innerWidth = previousWidth;
  }
});

it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("loads and selects the 101st incentive pool on direct entry on %s", async device => {
  render(<PoolIncentivizeContainer />, { wrapper: makeWrapper(device).wrapper });
  await screen.findByText("LATEPOOL/QUOTE");
  fireEvent.click(screen.getByText("common:select"));
  fireEvent.change(screen.getByPlaceholderText("IncentivizePool:incentiPool.form.pool.searchPlaceHolder"), { target: { value: "LATEPOOL" } });
  fireEvent.click(screen.getByText("LATEPOOL/QUOTE"));
  expect(screen.queryByText("common:select")).not.toBeInTheDocument();
  expect(screen.getAllByText("LATEPOOL/QUOTE")).toHaveLength(2);
});

it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.MOBILE])("links the 101st pool from swap and Best Pools on %s", async device => {
  const { unmount } = render(<SwapLiquidityContainer />, { wrapper: makeWrapper(device).wrapper });
  const swapLink = await screen.findByText("0.3%");
  expect(new URL(swapLink.closest("a")!.href).searchParams.get(QUERY_PARAMETER.POOL_PATH)).toBe(mockLastPool.poolPath);
  unmount();

  render(<BestPoolsContainer />, { wrapper: makeWrapper(device).wrapper });
  const bestLink = await screen.findByRole("link");
  expect(new URL(bestLink.getAttribute("href")!, "http://test").searchParams.get(QUERY_PARAMETER.POOL_PATH)).toBe(mockLastPool.poolPath);
});

it("does not show a missing pool or an empty Best Pools link when a later page fails", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { wrapper, client } = makeWrapper();
  const swap = render(<SwapLiquidityContainer />, { wrapper });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.pools])?.status).toBe("error"));
  expect(screen.queryByText("Swap:poolInfo.noPool")).not.toBeInTheDocument();
  swap.unmount();
  render(<BestPoolsContainer />, { wrapper });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.pools])?.status).toBe("error"));
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  log.mockRestore();
});

it("shows the missing-pool action for a complete empty inventory", async () => {
  const get = jest.fn().mockResolvedValue({ data: { data: [] } });
  mockRepository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  render(<SwapLiquidityContainer />, { wrapper: makeWrapper().wrapper });
  expect(await screen.findByText("Swap:poolInfo.noPool")).toBeInTheDocument();
});

it("shows recent tokens while pools load and after a pool page fails", async () => {
  const { promise: pageReady, resolve: releasePage } = Promise.withResolvers<void>();
  const get = jest.fn(async ({ url }: { url: string }) => {
    const page = Number(new URL(url, "http://test").searchParams.get("page") ?? 1);
    if (page === 2) {
      await pageReady;
      throw new Error("page request failed");
    }
    return { data: { data: mockPools.slice(0, 100) } };
  });
  mockRepository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { wrapper, client, store } = makeWrapper();
  store.set(TokenState.recents, JSON.stringify([{
    path: mockLastPool.tokenA.path,
    token: mockLastPool.tokenA,
    isLiquid: false,
    priceOf1d: { status: "POSITIVE", value: "0.00%" },
    priceGradeType: "NONE",
    isNative: false,
  }]));
  render(<HeaderContainer />, { wrapper });
  fireEvent.click(screen.getByText("Open header search"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(screen.getByText("Modal:search.recentSearch")).toBeInTheDocument();
  expect(screen.getByText("test/LATEPOOL")).toBeInTheDocument();
  expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
  await act(async () => { releasePage(); });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.pools])?.status).toBe("error"));
  expect(screen.getByText("test/LATEPOOL")).toBeInTheDocument();
  expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
  log.mockRestore();
});

it("does not report no header search results when a pool page fails", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { wrapper, client } = makeWrapper();
  render(<HeaderContainer />, { wrapper });
  fireEvent.click(screen.getByText("Open header search"));
  fireEvent.change(screen.getByPlaceholderText("header search"), { target: { value: "LATEPOOL" } });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.pools])?.status).toBe("error"));
  expect(screen.queryByText("common:noDataFound")).not.toBeInTheDocument();
  log.mockRestore();
});

it("reports no header search results for a complete empty inventory", async () => {
  const get = jest.fn().mockResolvedValue({ data: { data: [] } });
  mockRepository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  render(<HeaderContainer />, { wrapper: makeWrapper().wrapper });
  fireEvent.click(screen.getByText("Open header search"));
  fireEvent.change(screen.getByPlaceholderText("header search"), { target: { value: "LATEPOOL" } });
  expect(await screen.findByText("common:noDataFound")).toBeInTheDocument();
});

it("does not report an empty staking-pool list when a later incentivized page fails", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { wrapper, client } = makeWrapper();
  render(<AvailableStakingPoolsContainer />, { wrapper });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.incentivizePools, undefined])?.status).toBe("error"));
  expect(screen.queryByText("StakePosition:availablePools.empty")).not.toBeInTheDocument();
  log.mockRestore();
});

it("stops showing incentivized cards when the first complete inventory fails", async () => {
  const network = makeNetwork();
  network.failOn(2);
  mockRepository = new PoolRepositoryImpl(network.network, null, null);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { wrapper, client } = makeWrapper();
  const { container } = render(<IncentivizedPoolCardListContainer />, { wrapper });
  await waitFor(() => expect(client.getQueryState([QUERY_KEY.incentivizePools, undefined])?.status).toBe("error"));
  await waitFor(() => expect(container.firstChild).toBeNull());
  log.mockRestore();
});
