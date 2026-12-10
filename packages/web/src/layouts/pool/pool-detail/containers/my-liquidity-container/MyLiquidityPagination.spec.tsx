import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { PropsWithChildren } from "react";

import { NetworkClient } from "@common/clients/network-client";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import { PoolDetailPositionContext } from "@hooks/pool/ui/use-pool-detail-route";
import { initialPool } from "@models/pool/pool-model";
import { PositionMapper } from "@models/position/mapper/position-mapper";
import type { DisplayPoolPositionModel } from "@models/position/pool-position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { QUERY_KEY } from "@query/query-keys";
import { PositionRepositoryImpl } from "@repositories/position/position-repository-impl";
import type { PositionResponse } from "@repositories/position/response";
import { recordConfirmedPositionRemovals } from "@utils/position-removal-cache";

import MyLiquidityContainer from "./MyLiquidityContainer";
import { useMyLiquidityPages } from "./use-my-liquidity-pages";

let positions: PositionResponse[] = [];
let poolPath = "pool";
let breakpoint = "web";
let failPage: number | null = null;
let failFirstAll = false;
let failFirstOpen = false;
let duplicatePage = false;
let emptyPage: number | null = null;
let blockedPage: Promise<void> | null = null;
const wallet = { connected: true, account: { address: "caller" }, currentChainId: "chain", isSwitchNetwork: false };
const claimAll = jest.fn();
const claim = jest.fn();
const mockGetMessage = jest.fn();
let repository: PositionRepositoryImpl;
let client: QueryClient;

const get = jest.fn(async ({ url }: { url: string }) => {
  const request = new URL(url, "https://example.test");
  const page = Number(request.searchParams.get("page"));
  const limit = Number(request.searchParams.get("limit"));
  const withClosed = request.searchParams.get("withClosed") === "true";
  const owner = request.pathname.split("/")[2];
  if (page === 1 && !withClosed && failFirstOpen) throw new Error("initial page unavailable");
  if (page === 1 && withClosed && failFirstAll) throw new Error("initial page unavailable");
  if (page === failPage) throw new Error("page unavailable");
  if (page === 2 && blockedPage) await blockedPage;
  const filtered = positions.filter(position =>
    position.owner === owner && position.poolPath === request.searchParams.get("poolPath") &&
    (withClosed || !position.closed),
  );
  const rows = filtered.slice((page - 1) * limit, page * limit);
  if (page === emptyPage) rows.length = 0;
  if (duplicatePage && page === 2 && rows.length) rows[0] = filtered[19];
  return { data: { data: { positions: rows, totalCount: filtered.length } } };
});

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: () => ({ positionRepository: repository }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => poolPath, getAddress: () => null, asPath: "/earn/pool", movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/pool/data/use-pool-data", () => ({
  usePoolData: () => ({
    pools: ["pool", "other"].map(path => ({ ...initialPool, poolPath: path, tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" })),
    loading: false,
    isFetchedPools: true,
    isError: false,
  }),
}));
jest.mock("@hooks/pool/data/use-position", () => ({
  ...jest.requireActual("@hooks/pool/data/use-position"),
  usePosition: () => ({ claim, claimAll }),
}));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ breakpoint, handleBreakpoint: jest.fn() }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ beginBroadcast: () => ({ broadcastLoading: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn(), broadcastRejected: jest.fn() }) }),
}));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: mockGetMessage }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ tokens: [], tokenPrices: {}, updateBalances: jest.fn() }) }));
jest.mock("@query/address", () => ({ useGetUsernameByAddress: () => ({ data: "" }) }));
jest.mock("@query/portfolio", () => ({
  useGetPositionRewardSections: () => ({ data: null, isInitialLoading: false }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/my-liquidity/my-liquidity-header/MyLiquidityHeader", () => ({
  __esModule: true,
  default: ({ showClosePositionButton, isShowClosePosition, handleSetIsClosePosition, positionLength }: {
    showClosePositionButton: boolean; isShowClosePosition: boolean; handleSetIsClosePosition: () => void; positionLength: number;
  }) => <header><span>Count {positionLength}</span>{showClosePositionButton && <button onClick={handleSetIsClosePosition}>Closed {String(isShowClosePosition)}</button>}</header>,
}));
jest.mock("../../components/my-liquidity/my-liquidity-content/MyLiquidityContent", () => ({
  __esModule: true,
  default: ({ claimAll: onClaimAll }: { claimAll: () => void }) => <button onClick={onClaimAll}>Claim all</button>,
}));
jest.mock("../../components/my-liquidity/my-detailed-position-card/MyDetailedPositionCard", () => ({
  __esModule: true,
  default: ({ position, claim: onClaim }: { position: DisplayPoolPositionModel; claim: (position: DisplayPoolPositionModel) => void }) => (
    <article id={position.lpTokenId}>Position {position.lpTokenId}<button onClick={() => onClaim(position)}>Claim {position.lpTokenId}</button></article>
  ),
}));

function makePosition(id: number, owner = "caller", path = "pool", closed = false): PositionResponse {
  return {
    lpTokenId: String(id), poolPath: path, owner, staked: false, tickLower: "0", tickUpper: "1", liquidity: "100",
    tokenABalance: "1000000", tokenBBalance: "2000000", usdValue: "3", unclaimedFeeAAmount: "0",
    unclaimedFeeBAmount: "0", closed, totalClaimedUsd: "0", unclaimedFeeAUsd: "0", unclaimedFeeBUsd: "0", tokenUri: "",
    rewards: [{ rewardType: "SWAP_FEE", rewardToken: { ...GNOT_TOKEN, rewardType: "SWAP_FEE" }, totalAmount: "1000000", claimableAmount: "1000000", claimableUsd: "1", apr: "" }],
  };
}

function Providers({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}><Provider><GnoswapThemeProvider>{children}</GnoswapThemeProvider></Provider></QueryClientProvider>;
}

const view = (address = "caller", target?: PositionResponse) => (
  <PoolDetailPositionContext.Provider value={target ? PositionMapper.from(target) : null}>
    <MyLiquidityContainer addressContext={{ urlAddress: address, connectAddress: "caller", isOwner: address === "caller" }} isStakable />
  </PoolDetailPositionContext.Provider>
);
const cards = () => screen.queryAllByRole("article");
const requests = () => get.mock.calls.map(([request]) => new URL(request.url, "https://example.test"));

beforeEach(() => {
  jest.clearAllMocks();
  positions = [];
  poolPath = "pool";
  breakpoint = "web";
  failPage = null;
  failFirstAll = false;
  failFirstOpen = false;
  duplicatePage = false;
  emptyPage = null;
  blockedPage = null;
  wallet.account.address = "caller";
  wallet.currentChainId = "chain";
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }, logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  claimAll.mockResolvedValue(null);
  claim.mockResolvedValue(null);
  jest.spyOn(console, "error").mockImplementation(() => {});
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: jest.fn() });
});

afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it.each(["web", "mobile"])("appends 20 positions per click on %s, including a final partial page, and claims the loaded positions", async viewport => {
  breakpoint = viewport;
  positions = Array.from({ length: 45 }, (_, index) => ({
    ...makePosition(index + 1),
    usdValue: index < 20 ? "1" : "100",
  }));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  const firstPageIds = cards().map(card => card.id);
  expect(requests().every(request => request.searchParams.get("page") === "1" && request.searchParams.get("limit") === "20")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  expect(cards().slice(0, 20).map(card => card.id)).toEqual(firstPageIds);
  const firstTwoPageIds = cards().map(card => card.id);
  fireEvent.click(screen.getByRole("button", { name: "Claim all" }));
  expect(claimAll.mock.calls[0][0].input.positionsWithSwapFee).toHaveLength(40);
  expect(claimAll.mock.calls[0][0].input.positionsWithSwapFee).toContain("40");
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(45));
  expect(cards().slice(0, 40).map(card => card.id)).toEqual(firstTwoPageIds);
  expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument();
  expect(requests().filter(request => request.searchParams.get("page") === "2")).toHaveLength(1);
  expect(requests().filter(request => request.searchParams.get("page") === "3")).toHaveLength(1);
  expect(requests().every(request => request.searchParams.get("limit") === "20")).toBe(true);
});

it("keeps claim message totals exact for both a position and all loaded positions", async () => {
  const first = makePosition(1);
  const reward = first.rewards![0];
  positions = [
    {
      ...first,
      rewards: [{ ...reward, claimableUsd: "0.7" }, { ...reward, claimableUsd: "0.1" }],
    },
  ];
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(1));

  fireEvent.click(screen.getByRole("button", { name: "Claim 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Claim all" }));

  expect(mockGetMessage).toHaveBeenCalledTimes(2);
  expect(mockGetMessage).toHaveBeenNthCalledWith(1, expect.anything(), "pending", { tokenAAmount: "$0.8" });
  expect(mockGetMessage).toHaveBeenNthCalledWith(2, expect.anything(), "pending", { tokenAAmount: "$0.8" });
});

it("sorts adjacent large position USD values without losing precision", async () => {
  positions = [
    { ...makePosition(1), usdValue: "9007199254740992" },
    { ...makePosition(2), usdValue: "9007199254740993" },
  ];
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(2));

  expect(cards().map(card => card.id)).toEqual(["2", "1"]);
});

it("keeps earlier rows and retries the failed page without advancing", async () => {
  positions = Array.from({ length: 42 }, (_, index) => makePosition(index + 1));
  failPage = 2;
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  const retry = await screen.findByRole("button", { name: "Pool:chart.retry" });
  expect(cards()).toHaveLength(20);
  expect(requests().some(request => request.searchParams.get("page") === "3")).toBe(false);
  failPage = null;
  fireEvent.click(retry);
  await waitFor(() => expect(cards()).toHaveLength(40));
  expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled();
  expect(requests().filter(request => request.searchParams.get("page") === "2")).toHaveLength(2);
});

it("retries an unavailable first page needed for the closed-position switch", async () => {
  positions = [makePosition(1), makePosition(2, "caller", "pool", true)];
  failFirstAll = true;
  render(view(), { wrapper: Providers });
  const retry = await screen.findByRole("button", { name: "Pool:chart.retry: Pool:position.showClosed" });
  failFirstAll = false;
  fireEvent.click(retry);
  expect(await screen.findByRole("button", { name: "Closed false" })).toBeVisible();
});

it("allows a later page after an overlap and offers retry rather than reporting a complete list", async () => {
  positions = Array.from({ length: 45 }, (_, index) => makePosition(index + 1));
  duplicatePage = true;
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(39));
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled());
  expect(requests().filter(request => request.searchParams.get("page") === "2")).toHaveLength(2);
  expect(screen.getAllByText("Position 20", { exact: false })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(44));
  const retry = await screen.findByRole("button", { name: "Pool:chart.retry" });
  expect(requests().filter(request => request.searchParams.get("page") === "2").length).toBeLessThanOrEqual(3);
  duplicatePage = false;
  fireEvent.click(retry);
  await waitFor(() => expect(cards()).toHaveLength(45));
  expect(screen.queryByRole("button", { name: "Pool:chart.retry" })).not.toBeInTheDocument();
});

it("refreshes shifted pages and reaches every position inserted before the next offset", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  positions.unshift(makePosition(41));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(screen.getByText("Position 41", { exact: false })).toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(41));
  expect(new Set(cards().map(card => card.id))).toEqual(new Set(Array.from({ length: 41 }, (_, index) => String(index + 1))));
  expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument();
});

it("repairs overlapping pages when ordering changes without changing the total", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  [positions[0], positions[20]] = [positions[20], positions[0]];
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  expect(screen.getByText("Position 21", { exact: false })).toBeInTheDocument();
  expect(cards().filter(card => card.id === "1")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Pool:chart.retry" })).not.toBeInTheDocument();
});

it("keeps a later page reachable when an intermediate page is unexpectedly empty", async () => {
  positions = Array.from({ length: 45 }, (_, index) => makePosition(index + 1));
  emptyPage = 2;
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(requests().filter(request => request.searchParams.get("page") === "2").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(screen.getByText("Position 45", { exact: false })).toBeInTheDocument());
  expect(await screen.findByRole("button", { name: "Pool:chart.retry" })).toBeEnabled();
});

it("reconciles loaded pages after the first page shrinks", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  positions = positions.slice(0, 5);
  await act(async () => {
    await client.refetchQueries({ queryKey: [QUERY_KEY.positions, "chain", "caller", "pool", 1, 20, false], exact: false });
  });
  await waitFor(() => expect(cards()).toHaveLength(5));
  expect(screen.queryByText("Position 40", { exact: false })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument();
});

it("refreshes loaded later pages in rotation when the first page and total do not change", async () => {
  jest.useFakeTimers();
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  positions = [...positions.slice(0, 39), makePosition(41)];
  const firstRequests = requests().filter(request => request.searchParams.get("page") === "1").length;
  for (let index = 0; index < 3; index += 1) {
    await act(async () => { jest.advanceTimersByTime(5_000); await Promise.resolve(); });
  }
  expect(requests().filter(request => request.searchParams.get("page") === "1").length).toBeGreaterThan(firstRequests);
  expect(requests().filter(request => request.searchParams.get("page") === "2")).toHaveLength(1);
  await act(async () => { jest.advanceTimersByTime(15_000); });
  await waitFor(() => expect(screen.getByText("Position 41", { exact: false })).toBeInTheDocument());
  expect(screen.queryByText("Position 40", { exact: false })).not.toBeInTheDocument();
  expect(cards()).toHaveLength(40);
});

it("issues one later-page refresh per interval rather than polling all loaded pages together", async () => {
  jest.useFakeTimers();
  positions = Array.from({ length: 60 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  for (const count of [20, 40]) {
    await waitFor(() => expect(cards()).toHaveLength(count));
    fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  }
  await waitFor(() => expect(cards()).toHaveLength(60));
  const laterPages = () => requests().map(request => request.searchParams.get("page")).filter(page => page !== "1");
  const baseline = laterPages().length;
  await act(async () => { jest.advanceTimersByTime(30_000); });
  expect(laterPages().slice(baseline)).toEqual(["2"]);
  await act(async () => { jest.advanceTimersByTime(30_000); });
  expect(laterPages().slice(baseline)).toEqual(["2", "3"]);
});

it("keeps additional-page data stable across unrelated rerenders", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  const { result, rerender } = renderHook(() => useMyLiquidityPages({
    address: "caller", poolPath: "pool", withClosed: false, totalCount: 40,
    firstPageFetched: true, targetPosition: null,
  }), { wrapper: Providers });
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.positions).toHaveLength(20));
  const loadedPositions = result.current.positions;
  const pageNumbers = result.current.pageNumbers;
  rerender();
  expect(result.current.positions).toBe(loadedPositions);
  expect(result.current.pageNumbers).toBe(pageNumbers);
});

it("ignores a pending page from the previous owner or pool", async () => {
  positions = [
    ...Array.from({ length: 25 }, (_, index) => makePosition(index + 1)),
    ...Array.from({ length: 3 }, (_, index) => makePosition(index + 101, "other-owner", "pool")),
    ...Array.from({ length: 3 }, (_, index) => makePosition(index + 201, "other-owner", "other")),
  ];
  const deferred = Promise.withResolvers<void>();
  blockedPage = deferred.promise;
  const { rerender } = render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeDisabled();
  rerender(view("other-owner"));
  await waitFor(() => expect(cards()).toHaveLength(3));
  await act(async () => { deferred.resolve(); await deferred.promise; });
  expect(cards()).toHaveLength(3);
  expect(screen.queryByText("Position 21", { exact: false })).not.toBeInTheDocument();
  expect(within(cards()[0]).getByText(/Position 101/)).toBeInTheDocument();
  poolPath = "other";
  rerender(view("other-owner"));
  await waitFor(() => expect(within(cards()[0]).getByText(/Position 201/)).toBeInTheDocument());
});

it("resets pagination when the network changes while a page is pending", async () => {
  positions = Array.from({ length: 25 }, (_, index) => makePosition(index + 1));
  const deferred = Promise.withResolvers<void>();
  blockedPage = deferred.promise;
  const { rerender } = render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  positions = [makePosition(101), makePosition(102)];
  wallet.currentChainId = "another-chain";
  rerender(view());
  await waitFor(() => expect(cards()).toHaveLength(2));
  await act(async () => { deferred.resolve(); await deferred.promise; });
  expect(cards()).toHaveLength(2);
  expect(screen.queryByText("Position 21", { exact: false })).not.toBeInTheDocument();
  expect(screen.getByText("Position 101", { exact: false })).toBeInTheDocument();
});

it("starts the open and closed views at their own first page", async () => {
  positions = [
    ...Array.from({ length: 25 }, (_, index) => makePosition(index + 1)),
    ...Array.from({ length: 22 }, (_, index) => makePosition(index + 101, "caller", "pool", true)),
  ];
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(25));
  fireEvent.click(screen.getByRole("button", { name: "Closed false" }));
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  expect(requests().some(request => request.searchParams.get("page") === "2" && request.searchParams.get("withClosed") === "true")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Closed true" }));
  await waitFor(() => expect(cards()).toHaveLength(20));
});

it("keeps loaded rows and offers retry when a first-page refresh fails", async () => {
  positions = Array.from({ length: 25 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(25));
  failFirstOpen = true;
  await act(async () => { await client.invalidateQueries([QUERY_KEY.positions, "chain", "caller"]); });
  const retry = await screen.findByRole("button", { name: "Pool:chart.retry" });
  expect(cards()).toHaveLength(25);
  failFirstOpen = false;
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Pool:chart.retry" })).not.toBeInTheDocument());
  expect(cards()).toHaveLength(25);
});

it("excludes a confirmed removal on a later page from the displayed rows and claim", async () => {
  positions = Array.from({ length: 25 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(25));
  act(() => recordConfirmedPositionRemovals(client, "chain", "caller", "tx", [PositionMapper.from(positions[23])]));
  await waitFor(() => expect(cards()).toHaveLength(24));
  expect(screen.queryByText("Position 24", { exact: false })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Claim all" }));
  expect(claimAll.mock.calls[0][0].input.positionsWithSwapFee).not.toContain("24");
});

it("keeps a linked later position visible without fetching its preceding pages", async () => {
  positions = Array.from({ length: 45 }, (_, index) => makePosition(index + 1));
  const target = positions[44];
  render(view("caller", target), { wrapper: Providers });
  await waitFor(() => expect(screen.getByText("Position 45", { exact: false })).toBeInTheDocument());
  await waitFor(() => expect(cards()).toHaveLength(21));
  const firstPageIds = cards().map(card => card.id);
  expect(requests().every(request => request.searchParams.get("page") === "1")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Claim all" }));
  expect(claimAll.mock.calls[0][0].input.positionsWithSwapFee).toContain("45");
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(41));
  expect(cards().slice(0, 21).map(card => card.id)).toEqual(firstPageIds);
  const firstTwoPageIds = cards().map(card => card.id);
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(45));
  expect(cards().slice(0, 41).map(card => card.id)).toEqual(firstTwoPageIds);
  expect(screen.getAllByText("Position 45", { exact: false })).toHaveLength(1);
});

it("honors the closed toggle for a linked off-page position and excludes it from claims", async () => {
  positions = [
    ...Array.from({ length: 25 }, (_, index) => makePosition(index + 1)),
    makePosition(99, "caller", "pool", true),
  ];
  render(view("caller", positions[25]), { wrapper: Providers });
  await waitFor(() => expect(screen.getByText("Position 99", { exact: false })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Claim all" }));
  expect(claimAll.mock.calls[0][0].input.positionsWithSwapFee).not.toContain("99");
  fireEvent.click(screen.getByRole("button", { name: "Closed true" }));
  await waitFor(() => expect(screen.queryByText("Position 99", { exact: false })).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Closed false" }));
  await waitFor(() => expect(screen.getByText("Position 99", { exact: false })).toBeInTheDocument());
});

it("reopens pagination after an insertion ahead of two already loaded pages", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument();

  positions.unshift(makePosition(41));
  await act(async () => {
    await client.refetchQueries({ queryKey: [QUERY_KEY.positions, "chain", "caller", "pool", 1, 20, false] });
  });
  const more = await screen.findByRole("button", { name: "Earn:viewmore" });
  await waitFor(() => expect(more).toBeEnabled());
  fireEvent.click(more);
  await waitFor(() => expect(cards()).toHaveLength(41));
  expect(new Set(cards().map(card => card.id))).toEqual(new Set(Array.from({ length: 41 }, (_, index) => String(index + 1))));
});

it("releases the loading state when returning to a scope whose reconciliation is pending", async () => {
  positions = [
    ...Array.from({ length: 40 }, (_, index) => makePosition(index + 1)),
    makePosition(101, "other-owner"),
  ];
  const { rerender } = render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));

  const deferred = Promise.withResolvers<void>();
  blockedPage = deferred.promise;
  positions.unshift(makePosition(41));
  await act(async () => {
    await client.refetchQueries({ queryKey: [QUERY_KEY.positions, "chain", "caller", "pool", 1, 20, false] });
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeDisabled());
  rerender(view("other-owner"));
  await waitFor(() => expect(cards()).toHaveLength(1));
  rerender(view());
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled());
  blockedPage = null;
  await act(async () => { deferred.resolve(); await deferred.promise; });
});

it("uses a later page's increased total even without an overlap", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  positions.push(makePosition(41));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(40));
  await waitFor(() => expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(41));
  expect(screen.getByText("Position 41", { exact: false })).toBeInTheDocument();
});

it("repairs a lower total reported between offset fetches", async () => {
  positions = Array.from({ length: 40 }, (_, index) => makePosition(index + 1));
  render(view(), { wrapper: Providers });
  await waitFor(() => expect(cards()).toHaveLength(20));
  positions = positions.slice(15);
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(cards()).toHaveLength(25));
  await waitFor(() => expect(cards().map(card => card.id)).toEqual(
    expect.arrayContaining(Array.from({ length: 25 }, (_, index) => String(index + 16))),
  ));
  expect(screen.queryByText("Position 1", { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pool:chart.retry" })).not.toBeInTheDocument();
});
