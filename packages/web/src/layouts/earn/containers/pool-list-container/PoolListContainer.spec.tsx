import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import React from "react";

import { initialPool, PoolModel } from "@models/pool/pool-model";
import { QUERY_KEY } from "@query/query-keys";
import { PoolPage, PoolPageParams } from "@repositories/pool/pool-repository";
import { PoolRepositoryMock } from "@repositories/pool/pool-repository-mock";

import PoolListContainer from "./PoolListContainer";

const mockGetPoolPage = jest.fn();
const mockGetGnotPath = (token: PoolModel["tokenA"]) => token;

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage } }),
}));
jest.mock("@hooks/common/use-click-outside", () => ({
  __esModule: true,
  default: () => [{ current: null }, false, jest.fn()],
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: mockGetGnotPath }) }));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => ({ data: {} }) }));
jest.mock("../../components/pool-list/PoolList", () => {
  const { POOL_TYPE, TABLE_HEAD } = jest.requireActual("../../components/pool-list/types");
  return {
    __esModule: true,
  default: (props: {
    pools: { poolId: string; apr: string }[];
    isFetched: boolean;
    isError: boolean;
    onRetry: () => void;
    currentPage: number;
    totalPage: number;
    keyword: string;
    search: (event: React.ChangeEvent<HTMLInputElement>) => void;
    movePage: (page: number) => void;
    changePoolType: (value: string) => void;
    sort: (head: typeof TABLE_HEAD[keyof typeof TABLE_HEAD]) => void;
  }) => (
    <div>
      <input aria-label="search pools" value={props.keyword} onChange={props.search} />
      <div data-testid="page">{props.currentPage}/{props.totalPage}</div>
      <div data-testid="results">{props.isError ? "error" : props.isFetched ? props.pools.map(pool => pool.poolId).join(",") : "loading"}</div>
      <div data-testid="aprs">{props.pools.map(pool => pool.apr || "-").join(",")}</div>
      {props.isError && <button onClick={props.onRetry}>retry</button>}
      <button onClick={() => props.movePage(1)}>page one</button>
      <button onClick={() => props.movePage(6)}>page six</button>
      <button onClick={() => props.changePoolType(POOL_TYPE.INCENTIVIZED)}>incentivized</button>
      <button onClick={() => props.changePoolType(POOL_TYPE.NONE_INCENTIVIZED)}>non-incentivized</button>
      <button onClick={() => props.changePoolType(POOL_TYPE.ALL)}>all</button>
      <button onClick={() => props.sort(TABLE_HEAD.POOL_NAME)}>name</button>
      <button onClick={() => props.sort(TABLE_HEAD.TVL)}>tvl</button>
      <button onClick={() => props.sort(TABLE_HEAD.VOLUME)}>volume</button>
      <button onClick={() => props.sort(TABLE_HEAD.FEES)}>fees</button>
      <button onClick={() => props.sort(TABLE_HEAD.APR)}>apr</button>
    </div>
  ),
  };
});

it("shows the ranked page APR without waiting for the separate price grade query", async () => {
  mockGetPoolPage.mockResolvedValue({
    items: [{ ...pools[0], apr: "14.5" }, { ...pools[1], apr: "" }],
    totalCount: 2,
  });
  renderContainer();
  await waitFor(() => expect(screen.getByTestId("aprs")).toHaveTextContent("14.5,-"));
});

const pools: PoolModel[] = Array.from({ length: 101 }, (_, offset) => {
  const index = offset + 1;
  return {
    ...initialPool,
    id: `pool-${index}`,
    poolPath: `pool-${index}`,
    tokenA: { ...initialPool.tokenA, path: `token-${index}`, name: index === 1 ? "Needle" : `Token ${index}`, symbol: `T${index}` },
    tokenB: { ...initialPool.tokenB, path: "common", name: "Common", symbol: "COM" },
    incentivized: index % 2 === 0,
    tvl: String(index),
    fee: "3000",
    volume24h: index,
    feeUsd24h: index,
    totalApr: String(index),
  };
});
let fixtureCount = 101;

const renderContainer = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const view = render(
    <Provider>
      <QueryClientProvider client={client}>
        <PoolListContainer />
      </QueryClientProvider>
    </Provider>,
  );
  return { client, ...view };
};

beforeEach(() => {
  fixtureCount = 101;
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockImplementation((params: PoolPageParams) => new PoolRepositoryMock(pools.slice(0, fixtureCount)).getPoolPage(params));
});

it("searches beyond the first hundred pools with a bounded request and resets the page", async () => {
  renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  expect(screen.getByTestId("results")).not.toHaveTextContent("pool-1,");
  fireEvent.click(screen.getByText("page six"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("6/6"));
  fireEvent.change(screen.getByLabelText("search pools"), { target: { value: "  needle  " } });
  await waitFor(() => expect(screen.getByTestId("results")).toHaveTextContent("pool-1"));
  expect(screen.getByTestId("page")).toHaveTextContent("1/1");
  expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 20, search: "needle" }));
});

it.each([
  ["name", "name", "desc"],
  ["tvl", "tvl", "asc"],
  ["volume", "volume24h", "desc"],
  ["fees", "fees24h", "desc"],
  ["apr", "apr", "desc"],
])("sends %s sorting to the server and resets the current page", async (button, sortBy, sortDir) => {
  renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  fireEvent.click(screen.getByText("page six"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("6/6"));
  fireEvent.click(screen.getByText(button));
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, sortBy, sortDir })));
  fireEvent.click(screen.getByText(button));
  await waitFor(() =>
    expect(mockGetPoolPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, sortBy, sortDir: sortDir === "asc" ? "desc" : "asc" }),
    ),
  );
});

it("applies true, false, and all incentivized filters on the server", async () => {
  renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  fireEvent.click(screen.getByText("page six"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("6/6"));
  fireEvent.click(screen.getByText("incentivized"));
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, incentivized: true })));
  fireEvent.click(screen.getByText("non-incentivized"));
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, incentivized: false })));
  fireEvent.click(screen.getByText("all"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
});

it("clamps a page when a refresh reduces the filtered total", async () => {
  const { client } = renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  fireEvent.click(screen.getByText("page six"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("6/6"));
  fixtureCount = 41;
  await client.invalidateQueries({ queryKey: [QUERY_KEY.pools] });
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("3/3"));
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3, limit: 20 })));
});

it("keeps navigation and the requested page through failure and retry without showing stale rows", async () => {
  const firstAttempt = Promise.withResolvers<PoolPage>();
  const retryAttempt = Promise.withResolvers<PoolPage>();
  let pageSixCalls = 0;
  mockGetPoolPage.mockImplementation((params: PoolPageParams) => {
    if (params.page === 6) return ++pageSixCalls === 1 ? firstAttempt.promise : retryAttempt.promise;
    return new PoolRepositoryMock(pools).getPoolPage(params);
  });

  renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  expect(screen.getByTestId("results")).not.toHaveTextContent("loading");
  fireEvent.click(screen.getByText("page six"));
  expect(screen.getByTestId("page")).toHaveTextContent("6/6");
  expect(screen.getByTestId("results")).toHaveTextContent("loading");

  await act(async () => firstAttempt.reject(new Error("unavailable")));
  await waitFor(() => expect(screen.getByTestId("results")).toHaveTextContent("error"));
  expect(screen.getByTestId("page")).toHaveTextContent("6/6");
  fireEvent.click(screen.getByText("retry"));
  await waitFor(() => expect(pageSixCalls).toBe(2));
  expect(screen.getByTestId("page")).toHaveTextContent("6/6");
  expect(screen.getByTestId("results")).toHaveTextContent("loading");

  await act(async () => retryAttempt.resolve({ items: [pools[0]], totalCount: 101 }));
  await waitFor(() => expect(screen.getByTestId("results")).toHaveTextContent("pool-1"));
  expect(screen.getByTestId("page")).toHaveTextContent("6/6");
  fireEvent.click(screen.getByText("page one"));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
});

it("does not retain a previous filter's total or rows while a new filter loads", async () => {
  const filteredPage = Promise.withResolvers<PoolPage>();
  mockGetPoolPage.mockImplementation((params: PoolPageParams) =>
    params.incentivized ? filteredPage.promise : new PoolRepositoryMock(pools).getPoolPage(params),
  );

  renderContainer();
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/6"));
  fireEvent.click(screen.getByText("incentivized"));
  expect(screen.getByTestId("page")).toHaveTextContent("1/0");
  expect(screen.getByTestId("results")).toHaveTextContent("loading");
  await act(async () => filteredPage.resolve({ items: [pools[1]], totalCount: 1 }));
  await waitFor(() => expect(screen.getByTestId("page")).toHaveTextContent("1/1"));
  expect(screen.getByTestId("results")).toHaveTextContent("pool-2");
});
