import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { initialPool, PoolModel } from "@models/pool/pool-model";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { PoolPageParams } from "@repositories/pool/pool-repository";
import { PoolRepositoryMock } from "@repositories/pool/pool-repository-mock";
import { TokenState } from "@states/index";

import HeaderContainer from "./HeaderContainer";

const mockGetPoolPage = jest.fn();
const mockGetPoolDetail = jest.fn();
const mockGetGnotPath = (token: PoolModel["tokenA"]) => token;
let mockBreakpoint = "WEB";

jest.mock("@components/common/header/Header", () => ({
  __esModule: true,
  default: (props: {
    onSearchMenuToggle: () => void;
    search: (event: React.ChangeEvent<HTMLInputElement>) => void;
    keyword: string;
    mostLiquidity: { path: string }[];
    recents: { path: string; price: string }[];
    isPoolFetched: boolean;
    isPoolError: boolean;
    onRetryPools: () => void;
  }) => (
    <div>
      <button onClick={props.onSearchMenuToggle}>open search</button>
      <input aria-label="search" value={props.keyword} onChange={props.search} />
      <div data-testid="pools">{props.mostLiquidity.map(pool => pool.path).join(",")}</div>
      <div data-testid="recents">{props.recents.map(item => `${item.path}:${item.price}`).join(",")}</div>
      <div data-testid="pool-loading">{String(props.isPoolFetched)}</div>
      {props.isPoolError && <button onClick={props.onRetryPools}>retry pools</button>}
    </div>
  ),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage, getPoolDetailByPoolPath: mockGetPoolDetail } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ pathname: "/", movePageWithTokenPath: jest.fn(), movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/common/use-esc-close-modal", () => ({ __esModule: true, default: () => undefined }));
jest.mock("@hooks/common/use-prevent-scroll", () => ({ usePreventScroll: () => undefined }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ breakpoint: mockBreakpoint }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: mockGetGnotPath, wugnotPath: "wugnot" }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ account: null }) }));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({ useConnectWalletModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@query/address", () => ({ useGetAvgBlockTime: () => ({}) }));
jest.mock("@query/token", () => ({
  useGetTokens: () => ({ data: { tokens: [] }, isFetched: true, error: null }),
  useGetAllTokenPrices: () => ({ data: {} }),
}));

const pools: PoolModel[] = Array.from({ length: 101 }, (_, offset) => {
  const index = offset + 1;
  return {
    ...initialPool,
    id: `pool-${index}`,
    poolPath: `pool-${index}`,
    tokenA: { ...initialPool.tokenA, path: `token-${index}`, name: index === 1 ? "Needle" : `Token ${index}`, symbol: `T${index}`, displaySymbol: `T${index}` },
    tokenB: { ...initialPool.tokenB, path: "common", name: "Common", symbol: "COM", displaySymbol: "COM" },
    tvl: String(index),
    fee: "3000",
    totalApr: "1",
    apr: "1",
  };
});

it("searches all pools in a bounded request and refreshes recent pools independently of search results", async () => {
  mockGetPoolPage.mockImplementation((params: PoolPageParams) => new PoolRepositoryMock(pools).getPoolPage(params));
  mockGetPoolDetail.mockResolvedValue({ ...pools[0], tvl: "7777" });
  const recentToken = {
    path: "token-only",
    searchType: "",
    token: { path: "token-only", name: "Recent", symbol: "REC", displaySymbol: "REC", logoURI: "" },
    price: "-",
    priceOf1d: { status: MATH_NEGATIVE_TYPE.NEGATIVE, value: "" },
    fee: "",
    liquidity: 0,
    isNative: false,
    isLiquid: false,
    priceGradeType: TOKEN_PRICE_GRADE_TYPE.NONE,
  };
  const recentPool = {
    ...recentToken,
    path: "pool-1",
    token: { ...recentToken.token, path: "token-1" },
    tokenB: { path: "common", name: "Common", symbol: "COM", displaySymbol: "COM", logoURI: "" },
    fee: "0.3%",
    isLiquid: true,
  };
  const store = createStore();
  store.set(TokenState.recents, JSON.stringify([recentPool, recentToken]));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  render(
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <HeaderContainer />
      </QueryClientProvider>
    </Provider>,
  );

  expect(mockGetPoolPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("open search"));
  await waitFor(() => expect(screen.getByTestId("pools")).toHaveTextContent("pool-101"));
  await waitFor(() => expect(screen.getByTestId("recents")).toHaveTextContent("$7.77K"));
  expect(screen.getByTestId("recents")).toHaveTextContent("token-only");
  expect(mockGetPoolDetail).toHaveBeenCalledWith("pool-1", { signal: expect.any(AbortSignal), timeout: 15_000 });

  fireEvent.change(screen.getByLabelText("search"), { target: { value: "  needle  " } });
  await waitFor(() => expect(screen.getByTestId("pools")).toHaveTextContent("pool-1"));
  expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 3, search: "needle" }));
  expect(screen.getByTestId("recents")).toHaveTextContent("token-only");
});

it("retries the current failed search and discards the previous error when the search changes", async () => {
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockImplementation((params: PoolPageParams) =>
    params.search === "needle"
      ? Promise.reject(new Error("pool search failed"))
      : new PoolRepositoryMock(pools).getPoolPage(params),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  render(
    <Provider store={createStore()}>
      <QueryClientProvider client={client}>
        <HeaderContainer />
      </QueryClientProvider>
    </Provider>,
  );

  fireEvent.click(screen.getByText("open search"));
  fireEvent.change(screen.getByLabelText("search"), { target: { value: "needle" } });
  await screen.findByRole("button", { name: "retry pools" });
  expect(screen.getByTestId("pool-loading")).toHaveTextContent("false");

  mockGetPoolPage.mockImplementation((params: PoolPageParams) => new PoolRepositoryMock(pools).getPoolPage(params));
  fireEvent.click(screen.getByRole("button", { name: "retry pools" }));
  await waitFor(() => expect(screen.getByTestId("pools")).toHaveTextContent("pool-1"));
  expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ search: "needle" }));
  expect(screen.queryByRole("button", { name: "retry pools" })).not.toBeInTheDocument();

  mockGetPoolPage.mockRejectedValueOnce(new Error("pool search failed"));
  fireEvent.change(screen.getByLabelText("search"), { target: { value: "other" } });
  await screen.findByRole("button", { name: "retry pools" });
  fireEvent.change(screen.getByLabelText("search"), { target: { value: "needle" } });
  expect(screen.queryByRole("button", { name: "retry pools" })).not.toBeInTheDocument();
});

it.each(["WEB", "MOBILE"])("keeps cached search results after a background pool failure on %s", async breakpoint => {
  mockBreakpoint = breakpoint;
  mockGetPoolPage.mockReset();
  mockGetPoolPage.mockImplementation((params: PoolPageParams) => new PoolRepositoryMock(pools).getPoolPage(params));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const { unmount } = render(
    <Provider store={createStore()}>
      <QueryClientProvider client={client}>
        <HeaderContainer />
      </QueryClientProvider>
    </Provider>,
  );

  fireEvent.click(screen.getByText("open search"));
  fireEvent.change(screen.getByLabelText("search"), { target: { value: "needle" } });
  await waitFor(() => expect(screen.getByTestId("pools")).toHaveTextContent("pool-1"));

  mockGetPoolPage.mockRejectedValue(new Error("background refresh failed"));
  await act(async () => {
    await client.refetchQueries({ type: "active" });
  });
  await waitFor(() => expect(mockGetPoolPage).toHaveBeenLastCalledWith(expect.objectContaining({ search: "needle" })));
  expect(screen.getByTestId("pools")).toHaveTextContent("pool-1");
  expect(screen.getByTestId("pool-loading")).toHaveTextContent("true");
  expect(screen.queryByRole("button", { name: "retry pools" })).not.toBeInTheDocument();
  unmount();
  mockBreakpoint = "WEB";
});
