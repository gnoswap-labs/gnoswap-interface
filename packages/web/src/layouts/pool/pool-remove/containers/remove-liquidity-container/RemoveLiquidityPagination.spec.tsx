import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import { type PropsWithChildren } from "react";

import { NetworkClient } from "@common/clients/network-client";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { QUERY_KEY } from "@query/query-keys";
import { PositionRepositoryImpl } from "@repositories/position/position-repository-impl";
import { PositionResponse } from "@repositories/position/response";
import { createPoolMutationRefresh } from "@utils/pool-cache";

import RemoveLiquidityContainer from "./RemoveLiquidityContainer";
import RemovePositionModalContainer from "../remove-position-modal-container/RemovePositionModalContainer";

let positions: PositionResponse[] = [];
let poolPath = "pool";
let positionId: string | null = null;
let width = 1280;
let failPage: number | null = null;
let failStakedPage: number | null = null;
let failPoolDetail = false;
let ignoreUnstakedFilter = false;
let ignoreClosedFilter = false;
const wallet = { connected: true, availNetwork: true, account: { address: "caller" }, currentChainId: "chain", walletClient: { getWalletType: () => "ADENA" } };
const removeLiquidity = jest.fn();
const push = jest.fn();
const getPools = jest.fn();
const getPoolDetailByPoolPath = jest.fn(async (path: string) => {
  if (failPoolDetail) throw new Error("pool unavailable");
  return { ...initialPool, poolPath: path, tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" };
});
let repository: PositionRepositoryImpl;
let client: QueryClient;

const get = jest.fn(async ({ url }: { url: string }) => {
  const request = new URL(url, "https://example.test");
  const page = Number(request.searchParams.get("page"));
  const limit = Number(request.searchParams.get("limit"));
  const staked = request.searchParams.get("staked");
  if (request.searchParams.has("stakedOnly")) throw new Error("unexpected legacy staking filter");
  if ((staked === "true" ? failStakedPage : failPage) === page) throw new Error("later page unavailable");
  const owner = request.pathname.split("/")[2];
  const filtered = positions.filter(position =>
    position.owner === owner && position.poolPath === request.searchParams.get("poolPath") && (!position.closed || ignoreClosedFilter) &&
    (staked === null || (staked === "false" && ignoreUnstakedFilter) || position.staked === (staked === "true")),
  );
  return { data: { data: { positions: filtered.slice((page - 1) * limit, page * limit), totalCount: filtered.length } } };
});

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: repository, poolRepository: { getPools, getPoolDetailByPoolPath } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => poolPath, getPositionId: () => positionId, asPath: "/pool/remove", push }),
}));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ width, handleBreakpoint: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }) }));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: () => ({}) }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateBalances: jest.fn() }) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: [
      { token: { symbol: "GNOT", path: GNOT_TOKEN.path }, displayAmount: "1" },
      { token: { symbol: "B", path: "b" }, displayAmount: "2" },
    ],
    unclaimedFees: [],
    totalLiquidityUSD: "$3",
  }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));
jest.mock("@query/pools", () => ({ ...jest.requireActual("@query/pools"), useGetWithdrawalFee: () => ({}) }));

function makePosition(id: number, staked: boolean, owner = "caller", path = "pool"): PositionResponse {
  return {
    lpTokenId: String(id), poolPath: path, owner, staked, tickLower: "0", tickUpper: "1", liquidity: String(id * 100),
    tokenABalance: "1000000", tokenBBalance: "2000000", usdValue: "3", unclaimedFeeAAmount: "0",
    unclaimedFeeBAmount: "0", closed: false, totalClaimedUsd: "0", unclaimedFeeAUsd: "0", unclaimedFeeBUsd: "0", tokenUri: "",
  };
}

function Providers({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={client}>
      <Provider><GnoswapThemeProvider>{children}</GnoswapThemeProvider></Provider>
    </QueryClientProvider>
  );
}

const page = () => <><RemoveLiquidityContainer /><ModalContainer /></>;
const checkbox = (id: number | "all") => document.getElementById(id === "all" ? "checkbox-all" : `checkbox-item-${id}`) as HTMLInputElement;

beforeEach(() => {
  jest.clearAllMocks();
  positions = [];
  poolPath = "pool";
  positionId = null;
  width = 1280;
  failPage = null;
  failStakedPage = null;
  failPoolDetail = false;
  ignoreUnstakedFilter = false;
  ignoreClosedFilter = false;
  wallet.connected = true;
  wallet.account.address = "caller";
  wallet.currentChainId = "chain";
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }, logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  repository.removeLiquidity = removeLiquidity;
  removeLiquidity.mockResolvedValue({ code: 5000 });
});

afterEach(() => { client.clear(); jest.restoreAllMocks(); });

it.each([0, 20, 21])("shows the eligible positions for %i open positions", async count => {
  positions = Array.from({ length: count }, (_, index) => makePosition(index + 1, index < 20));
  render(page(), { wrapper: Providers });

  if (count === 0) expect(await screen.findByText("business:noPosition")).toBeVisible();
  if (count >= 20) await waitFor(() => expect(checkbox(1)).toBeDisabled());
  if (count === 21) {
    await screen.findByText("common:select_all (0/1)");
    expect(checkbox(21)).not.toBeDisabled();
    fireEvent.click(checkbox(21));
    expect(screen.getByText("common:select_all (1/1)")).toBeVisible();
    expect(screen.getByRole("button", { name: "RemovePosition:title" })).toBeEnabled();
  } else {
    expect(checkbox("all")).toBeDisabled();
  }
});

it("loads a position in a pool beyond the first 100 without requesting the pool list", async () => {
  poolPath = "pool-101";
  positions = [makePosition(101, false, "caller", poolPath)];
  render(page(), { wrapper: Providers });

  await screen.findByText("common:select_all (0/1)");
  expect(checkbox(101)).not.toBeDisabled();
  expect(getPoolDetailByPoolPath).toHaveBeenCalledWith("pool-101", expect.anything());
  expect(getPools).not.toHaveBeenCalled();
});

it("keeps removal disabled when a pool detail fails and retries that detail", async () => {
  failPoolDetail = true;
  positions = [makePosition(101, false)];
  render(page(), { wrapper: Providers });

  expect(await screen.findAllByRole("alert")).not.toHaveLength(0);
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  failPoolDetail = false;
  fireEvent.click(screen.getAllByRole("button", { name: "Pool:chart.retry" })[0]);
  await screen.findByText("common:select_all (0/1)");
  expect(checkbox(101)).not.toBeDisabled();
  expect(getPools).not.toHaveBeenCalled();
});

it.each([1280, 375])("selects and submits later-page eligible positions at width %i", async viewportWidth => {
  width = viewportWidth;
  positionId = "101";
  positions = [
    ...Array.from({ length: 50 }, (_, index) => makePosition(index + 1, true)),
    ...Array.from({ length: 52 }, (_, index) => makePosition(index + 51, false)),
  ];
  render(page(), { wrapper: Providers });

  await screen.findByText("common:select_all (1/52)");
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  expect(checkbox(101)).toBeChecked();
  expect(get.mock.calls.some(([request]) => request.url.includes("staked=false") && request.url.includes("page=2"))).toBe(true);
  expect(get.mock.calls.some(([request]) => {
    const params = new URL(request.url, "https://example.test").searchParams;
    return params.get("staked") === "true" && params.get("page") === "2";
  })).toBe(false);
  fireEvent.click(checkbox(102));
  expect(screen.getByText("common:select_all (2/52)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));

  const modal = document.querySelector(".modal-body") as HTMLElement;
  await waitFor(() => expect(within(modal).getAllByText("GNOT/GNOT")).toHaveLength(2));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  const request = removeLiquidity.mock.calls[0][0];
  expect(request.lpTokenIds).toEqual(["101", "102"]);
  expect(request.positionLiquidities["101"]).toBe("10100");
  expect(request.positionLiquidities["102"]).toBe("10200");
});

it("keeps adjacent large LP token IDs distinct when selecting and submitting positions", async () => {
  const firstId = "9007199254740992";
  const secondId = "9007199254740993";
  positionId = secondId;
  positions = [
    { ...makePosition(1, false), lpTokenId: firstId, liquidity: "9007199254740993" },
    { ...makePosition(2, false), lpTokenId: secondId, liquidity: "9007199254740995" },
  ];
  render(page(), { wrapper: Providers });

  await screen.findByText("common:select_all (1/2)");
  const first = document.getElementById(`checkbox-item-${firstId}`) as HTMLInputElement;
  const second = document.getElementById(`checkbox-item-${secondId}`) as HTMLInputElement;
  expect(first).not.toBeChecked();
  expect(second).toBeChecked();
  fireEvent.click(first);
  expect(screen.getByText("common:select_all (2/2)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0]).toEqual(expect.objectContaining({
    lpTokenIds: [firstId, secondId],
    positionLiquidities: { [firstId]: "9007199254740993", [secondId]: "9007199254740995" },
  }));
});

it("selects and submits every eligible page without including staked positions", async () => {
  positions = [
    ...Array.from({ length: 50 }, (_, index) => makePosition(index + 1, true)),
    ...Array.from({ length: 51 }, (_, index) => makePosition(index + 51, false)),
  ];
  render(page(), { wrapper: Providers });

  await screen.findByText("common:select_all (0/51)");
  fireEvent.click(checkbox("all"));
  expect(screen.getByText("common:select_all (51/51)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0].lpTokenIds).toEqual(
    Array.from({ length: 51 }, (_, index) => String(index + 51)),
  );
});

it("restarts a shifting scan before exposing select all and submits the refreshed positions", async () => {
  positions = Array.from({ length: 52 }, (_, index) => makePosition(index + 1, false));
  const getPage = repository.getPositionsByAddress;
  const pageBlocked = Promise.withResolvers<void>();
  const resumePage = Promise.withResolvers<void>();
  let shifted = false;
  jest.spyOn(repository, "getPositionsByAddress").mockImplementation(async (address, options) => {
    if (options?.staked === false && options.page === 2 && !shifted) {
      shifted = true;
      positions[0] = makePosition(1, true);
      pageBlocked.resolve();
      await resumePage.promise;
    }
    return getPage(address, options);
  });

  render(page(), { wrapper: Providers });
  await pageBlocked.promise;
  expect(checkbox("all")).toBeDisabled();
  expect(checkbox(1)).toBeNull();
  await act(async () => { resumePage.resolve(); });

  await screen.findByText("common:select_all (0/51)");
  expect(checkbox(1)?.disabled ?? true).toBe(true);
  expect(checkbox(51)).toBeEnabled();
  expect(checkbox(52)).toBeEnabled();
  const pages = repository.getPositionsByAddress as jest.Mock;
  expect(pages.mock.calls.filter(([, options]) => options.staked === false).map(([, options]) => options.page))
    .toEqual([1, 2, 1, 2]);
  fireEvent.click(checkbox("all"));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0].lpTokenIds).toEqual(
    Array.from({ length: 51 }, (_, index) => String(index + 2)),
  );
});

it("does not expose a partial select all when both scans drift", async () => {
  positions = Array.from({ length: 52 }, (_, index) => makePosition(index + 1, false));
  const getPage = repository.getPositionsByAddress;
  let changed = 0;
  jest.spyOn(repository, "getPositionsByAddress").mockImplementation(async (address, options) => {
    if (options?.staked === false && options.page === 2) {
      positions[changed] = makePosition(changed + 1, true);
      changed++;
    }
    return getPage(address, options);
  });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(checkbox("all")).toBeDisabled();
  expect(checkbox(1)).toBeNull();
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it("does not expose the abandoned scan if a later page fails after a restart", async () => {
  positions = Array.from({ length: 52 }, (_, index) => makePosition(index + 1, false));
  const getPage = repository.getPositionsByAddress;
  let secondPageRequests = 0;
  jest.spyOn(repository, "getPositionsByAddress").mockImplementation(async (address, options) => {
    if (options?.staked === false && options.page === 2) {
      if (++secondPageRequests === 2) throw new Error("later page unavailable");
      positions[0] = makePosition(1, true);
    }
    return getPage(address, options);
  });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(secondPageRequests).toBe(2);
  expect(checkbox("all")).toBeDisabled();
  expect(checkbox(1)).toBeNull();
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it.each([false, true])("does not submit a staked URL position when the API ignores the filter: %s", async ignored => {
  ignoreUnstakedFilter = ignored;
  positionId = "1";
  positions = [makePosition(1, true), makePosition(2, false)];
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (0/1)");
  expect(checkbox("all")).not.toBeChecked();
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  fireEvent.click(checkbox("all"));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0].lpTokenIds).toEqual(["2"]);
});

it("does not show an empty or partial list when a later page fails, and recovers", async () => {
  positions = Array.from({ length: 51 }, (_, index) => makePosition(index + 1, false));
  failPage = 2;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByText("business:noPosition")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  expect(checkbox(1)).toBeNull();
  failPage = null;
  const getAll = repository.getAllPositionsByAddress;
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  jest.spyOn(repository, "getAllPositionsByAddress").mockImplementation(async (address, options) => {
    started.resolve();
    await resume.promise;
    return getAll(address, options);
  });
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await started.promise;
  expect(checkbox("all")).toBeDisabled();
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();
  await act(async () => { resume.resolve(); });
  await screen.findByText("common:select_all (0/51)");
  expect(checkbox(51)).not.toBeDisabled();
});

it("does not automatically retry an unrelated full-scan failure", async () => {
  client.clear();
  client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } }, logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  positions = Array.from({ length: 51 }, (_, index) => makePosition(index + 1, false));
  failPage = 2;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  const failedScans = get.mock.calls.filter(([request]) => {
    const params = new URL(request.url, "https://example.test").searchParams;
    return params.get("staked") === "false" && params.get("page") === "2";
  });
  expect(failedScans).toHaveLength(1);
  expect(checkbox("all")).toBeDisabled();
});

it("waits for its own fresh scan even when the page has cached data and an in-flight refresh", async () => {
  positions = Array.from({ length: 51 }, (_, index) => makePosition(index + 1, false));
  positionId = "51";
  const getAll = repository.getAllPositionsByAddress;
  const pageBlocked = Promise.withResolvers<void>();
  const releasePage = Promise.withResolvers<void>();
  const releaseModal = Promise.withResolvers<void>();
  let gate = false;
  let blocked = 0;
  jest.spyOn(repository, "getAllPositionsByAddress").mockImplementation(async (address, options) => {
    if (gate) {
      blocked++;
      if (blocked === 1) {
        pageBlocked.resolve();
        await releasePage.promise;
      } else if (blocked === 2) {
        await releaseModal.promise;
      }
    }
    return getAll(address, options);
  });
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/51)");

  gate = true;
  let pageRefresh: Promise<void>;
  act(() => {
    pageRefresh = client.refetchQueries([QUERY_KEY.positions, "chain", "caller"]);
  });
  await pageBlocked.promise;
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(blocked).toBe(2));
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();

  await act(async () => { releasePage.resolve(); await pageRefresh; });
  expect(confirm).toBeDisabled();
  await act(async () => { releaseModal.resolve(); });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0].lpTokenIds).toEqual(["51"]);
});

it("requires another fresh scan when a confirmation is reopened", async () => {
  positions = [makePosition(1, false)];
  positionId = "1";
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/1)");
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeEnabled());
  fireEvent.click(document.querySelector(".modal-body .close-wrap") as HTMLElement);

  const getAll = repository.getAllPositionsByAddress;
  const blocked = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  jest.spyOn(repository, "getAllPositionsByAddress").mockImplementation(async (address, options) => {
    blocked.resolve();
    await resume.promise;
    return getAll(address, options);
  });
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await blocked.promise;
  expect(confirm).toBeDisabled();
  await act(async () => { resume.resolve(); });
  await waitFor(() => expect(confirm).toBeEnabled());
});

it("keeps a fresh confirmation usable during a later background scan", async () => {
  positions = [makePosition(1, false)];
  positionId = "1";
  const getAll = repository.getAllPositionsByAddress;
  let blocked = 0;
  const resume = Promise.withResolvers<void>();
  let gate = false;
  jest.spyOn(repository, "getAllPositionsByAddress").mockImplementation(async (address, options) => {
    if (gate) {
      blocked++;
      await resume.promise;
    }
    return getAll(address, options);
  });
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/1)");
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());

  gate = true;
  let refresh: Promise<void>;
  act(() => { refresh = client.refetchQueries([QUERY_KEY.positions, "chain", "caller"]); });
  await waitFor(() => expect(blocked).toBe(2));
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  await act(async () => { resume.resolve(); await refresh; });
});

it("blocks confirmation on a pool detail error and recovers with a fresh confirmation scan", async () => {
  poolPath = "pool-101";
  positions = [makePosition(1, false, "caller", poolPath)];
  positionId = "1";
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/1)");
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const modal = document.querySelector(".modal-body") as HTMLElement;
  const confirm = within(modal).getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());

  failPoolDetail = true;
  await act(async () => { await client.refetchQueries([QUERY_KEY.poolDetail, "chain", poolPath]); });
  expect(await within(modal).findByRole("alert")).toHaveTextContent("Error:issues");
  expect(confirm).toBeDisabled();
  failPoolDetail = false;
  fireEvent.click(within(modal).getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(getPools).not.toHaveBeenCalled();
});

it("does not use cached data after the first confirmation scan fails", async () => {
  positions = Array.from({ length: 51 }, (_, index) => makePosition(index + 1, false));
  positionId = "51";
  client.clear();
  client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } }, logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/51)");

  failPage = 2;
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(console.error).toHaveBeenCalled());
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();

  failPage = null;
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(confirm).toBeEnabled());
});

it.each(["staked", "closed"])("rejects a selection that became %s before confirmation opened", async changed => {
  positions = [makePosition(1, false), makePosition(2, false)];
  positionId = "1";
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/2)");
  ignoreClosedFilter = true;
  positions = [changed === "staked" ? makePosition(1, true) : { ...makePosition(1, false), closed: true }, makePosition(2, false)];
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();

  if (changed === "closed") {
    await act(async () => { await client.refetchQueries(); });
    await screen.findByText("common:select_all (0/1)");
    expect(checkbox(1)).toBeNull();
  }
  positions = [makePosition(1, false), makePosition(2, false)];
  await act(async () => { await client.refetchQueries(); });
  expect(confirm).toBeDisabled();
});

it.each([false, true])("invalidates an open confirmation when a selected position becomes staked (filter ignored: %s)", async ignored => {
  ignoreUnstakedFilter = ignored;
  positions = [makePosition(1, false), makePosition(2, false)];
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (0/2)");
  fireEvent.click(checkbox("all"));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());

  positions = [makePosition(1, false), makePosition(2, true)];
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(screen.getByText("common:select_all (1/1)")).toBeVisible());
  await waitFor(() => expect(checkbox(2)).toBeDisabled());
  expect(confirm).toBeDisabled();
  positions = [makePosition(1, false), makePosition(2, false)];
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(screen.getByText("common:select_all (1/2)")).toBeVisible());
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it("disables an open confirmation when a later-page refresh fails", async () => {
  positions = Array.from({ length: 51 }, (_, index) => makePosition(index + 1, false));
  positionId = "51";
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/51)");
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  failPage = 2;
  await act(async () => { await client.refetchQueries(); });
  const modal = document.querySelector(".modal-body") as HTMLElement;
  await within(modal).findByRole("alert");
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it("loads read-only staked rows on demand without changing the eligible selection", async () => {
  positions = [...Array.from({ length: 45 }, (_, index) => makePosition(index + 1, true)), makePosition(46, false)];
  render(page(), { wrapper: Providers });

  await screen.findByText("common:select_all (0/1)");
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  expect(checkbox(21)).toBeNull();
  expect(get.mock.calls.some(([request]) => {
    const params = new URL(request.url, "https://example.test").searchParams;
    return params.get("staked") === "true" && params.get("page") === "2";
  })).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(checkbox(21)).toBeDisabled());
  expect(checkbox(41)).toBeNull();
  expect(screen.getByText("common:select_all (0/1)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(checkbox(45)).toBeDisabled());
  expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument();
});

it("shows only the eligible row after an external unstake without refreshing staked pages", async () => {
  positions = [makePosition(1, true), makePosition(2, false)];
  render(page(), { wrapper: Providers });
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  const stakedRequests = () => get.mock.calls.filter(([request]) =>
    new URL(request.url, "https://example.test").searchParams.get("staked") === "true",
  ).length;
  const before = stakedRequests();

  positions[0] = makePosition(1, false);
  await act(async () => {
    await client.refetchQueries({ predicate: query => query.queryKey[0] === QUERY_KEY.positions && query.queryKey[10] === false });
  });
  await waitFor(() => expect(checkbox(1)).toBeEnabled());
  expect(document.querySelectorAll('[id="checkbox-item-1"]')).toHaveLength(1);
  fireEvent.click(checkbox(1));
  expect(checkbox(1)).toBeChecked();
  expect(screen.getByText("common:select_all (1/2)")).toBeVisible();
  expect(stakedRequests()).toBe(before);
});

it("retries the eligible and staked errors independently and keeps removal disabled until eligible recovery", async () => {
  positions = [makePosition(1, true), makePosition(2, false)];
  failPage = 1;
  failStakedPage = 1;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });
  await screen.findByRole("alert");
  expect(checkbox("all")).toBeDisabled();
  expect(screen.getByRole("button", { name: "RemovePosition:btn.selectPosi" })).toBeDisabled();

  const countRequests = (staked: string) => get.mock.calls.filter(([request]) =>
    new URL(request.url, "https://example.test").searchParams.get("staked") === staked,
  ).length;
  const stakedBefore = countRequests("true");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(countRequests("false")).toBe(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Pool:chart.retry" })).toBeEnabled());
  expect(countRequests("true")).toBe(stakedBefore);
  expect(checkbox("all")).toBeDisabled();

  failPage = null;
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await screen.findByText("common:select_all (0/1)");
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  expect(countRequests("true")).toBe(stakedBefore);
  failStakedPage = null;
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  fireEvent.click(checkbox(2));
  expect(screen.getByRole("button", { name: "RemovePosition:title" })).toBeEnabled();
});

it("does not poll loaded read-only pages and refreshes them after an indexed mutation", async () => {
  jest.useFakeTimers();
  try {
    positions = [...Array.from({ length: 45 }, (_, index) => makePosition(index + 1, true)), makePosition(46, false)];
    render(page(), { wrapper: Providers });
    await screen.findByText("common:select_all (0/1)");
    await waitFor(() => expect(checkbox(1)).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
    await waitFor(() => expect(checkbox(21)).toBeDisabled());

    const stakedRequests = () => get.mock.calls.filter(([request]) =>
      new URL(request.url, "https://example.test").searchParams.get("staked") === "true",
    ).length;
    const requestsBeforeTimePasses = stakedRequests();
    await act(async () => { jest.advanceTimersByTime(15_001); });
    expect(stakedRequests()).toBe(requestsBeforeTimePasses);

    positions[0] = makePosition(1, false);
    const refresh = createPoolMutationRefresh(client, {
      poolPaths: ["pool"], chainId: "chain", address: "caller", updateBalances: jest.fn(),
    });
    await act(async () => { await refresh.onEmit("SUCCESS"); });
    await waitFor(() => expect(checkbox(41)).toBeDisabled());
    await waitFor(() => expect(checkbox(1)).toBeEnabled());
    expect(stakedRequests()).toBe(requestsBeforeTimePasses + 2);
  } finally {
    jest.useRealTimers();
  }
});

it("keeps View more visible during refresh and shows loading only for the next page", async () => {
  positions = [...Array.from({ length: 45 }, (_, index) => makePosition(index + 1, true)), makePosition(46, false)];
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (0/1)");
  await waitFor(() => expect(checkbox(1)).toBeDisabled());

  const getPage = repository.getPositionsByAddress;
  const refreshBlocked = Promise.withResolvers<void>();
  const releaseRefresh = Promise.withResolvers<void>();
  const nextBlocked = Promise.withResolvers<void>();
  const releaseNext = Promise.withResolvers<void>();
  let holdRefresh = true;
  let holdNext = true;
  jest.spyOn(repository, "getPositionsByAddress").mockImplementation(async (address, options) => {
    if (options?.staked === true && options.page === 1 && holdRefresh) {
      refreshBlocked.resolve();
      await releaseRefresh.promise;
    }
    if (options?.staked === true && options.page === 2 && holdNext) {
      nextBlocked.resolve();
      await releaseNext.promise;
    }
    return getPage(address, options);
  });

  let refresh: Promise<void>;
  act(() => { refresh = client.invalidateQueries([QUERY_KEY.positions, "chain", "caller"]); });
  await refreshBlocked.promise;
  expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled();
  holdRefresh = false;
  await act(async () => { releaseRefresh.resolve(); await refresh; });

  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await nextBlocked.promise;
  await waitFor(() => expect(screen.queryByRole("button", { name: "Earn:viewmore" })).not.toBeInTheDocument());
  expect(checkbox(46)).toBeEnabled();
  holdNext = false;
  await act(async () => { releaseNext.resolve(); });
  await waitFor(() => expect(checkbox(21)).toBeDisabled());
  expect(screen.getByRole("button", { name: "Earn:viewmore" })).toBeEnabled();
});

it("keeps eligible positions usable when the read-only staked list fails and retries it", async () => {
  positions = [makePosition(1, true), makePosition(2, false)];
  failStakedPage = 1;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });

  await screen.findByRole("alert");
  await screen.findByText("common:select_all (0/1)");
  fireEvent.click(checkbox(2));
  expect(screen.getByRole("button", { name: "RemovePosition:title" })).toBeEnabled();
  failStakedPage = null;
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(checkbox(1)).toBeDisabled());
  expect(checkbox(2)).toBeChecked();
});

it("retries both a failed staked next page and a failed refresh of loaded pages", async () => {
  positions = [...Array.from({ length: 21 }, (_, index) => makePosition(index + 1, true)), makePosition(22, false)];
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (0/1)");
  await waitFor(() => expect(checkbox(1)).toBeDisabled());

  failStakedPage = 2;
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await screen.findByRole("alert");
  expect(checkbox(1)).toBeDisabled();
  failStakedPage = null;
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(checkbox(21)).toBeDisabled());

  failStakedPage = 1;
  await act(async () => { await client.refetchQueries(); });
  await screen.findByRole("alert");
  failStakedPage = null;
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(checkbox(21)).toBeDisabled();
});

it.each(["account", "chain", "pool", "disconnect"])(
  "invalidates an open confirmation after a %s change",
  async scope => {
    positions = [makePosition(1, false)];
    const modal = () => (
      <RemovePositionModalContainer poolPath="pool" selectedIds={["1"]} openedAddress="caller" openedChainId="chain" openedPositionId={null} />
    );
    const { rerender } = render(modal(), { wrapper: Providers });
    const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
    await waitFor(() => expect(confirm).toBeEnabled());

    if (scope === "account") wallet.account.address = "other";
    if (scope === "chain") wallet.currentChainId = "other";
    if (scope === "pool") poolPath = "other";
    if (scope === "disconnect") wallet.connected = false;
    rerender(modal());
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(removeLiquidity).not.toHaveBeenCalled();
  },
);

it.each([
  ["1", "2"],
  [null, "2"],
  ["1", null],
] as const)("invalidates an open confirmation when the URL position changes from %s to %s", async (opened, next) => {
  positions = [makePosition(1, false), makePosition(2, false)];
  positionId = opened;
  const { rerender } = render(page(), { wrapper: Providers });
  await screen.findByText(opened ? "common:select_all (1/2)" : "common:select_all (0/2)");
  if (!opened) fireEvent.click(checkbox(1));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  const modal = document.querySelector(".modal-body") as HTMLElement;
  expect(within(modal).getByText("GNOT/GNOT")).toBeVisible();

  positionId = next;
  rerender(page());
  expect(confirm).toBeDisabled();
  expect(within(modal).queryByText("GNOT/GNOT")).not.toBeInTheDocument();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();

  positionId = opened;
  rerender(page());
  expect(confirm).toBeDisabled();
  expect(within(modal).queryByText("GNOT/GNOT")).not.toBeInTheDocument();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it("submits the new URL position only after reopening confirmation", async () => {
  positions = [makePosition(1, false), makePosition(2, false)];
  positionId = "1";
  const { rerender } = render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/2)");
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const oldConfirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(oldConfirm).toBeEnabled());

  positionId = "2";
  rerender(page());
  expect(oldConfirm).toBeDisabled();
  fireEvent.click(document.querySelector(".modal-body .close-wrap") as HTMLElement);
  await waitFor(() => expect(checkbox(2)).toBeChecked());
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(removeLiquidity).toHaveBeenCalledTimes(1));
  expect(removeLiquidity.mock.calls[0][0].lpTokenIds).toEqual(["2"]);
});

it("keeps an invalidated confirmation empty when its in-flight position refresh resolves", async () => {
  positions = [makePosition(1, false), makePosition(2, false)];
  positionId = "1";
  const getPage = repository.getPositionsByAddress;
  let hold = false;
  const pageBlocked = Promise.withResolvers<void>();
  const resumePage = Promise.withResolvers<void>();
  jest.spyOn(repository, "getPositionsByAddress").mockImplementation(async (address, options) => {
    if (hold && options?.staked === false) {
      pageBlocked.resolve();
      await resumePage.promise;
    }
    return getPage(address, options);
  });
  const { rerender } = render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (1/2)");
  hold = true;
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:title" }));
  await pageBlocked.promise;
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  const modal = document.querySelector(".modal-body") as HTMLElement;
  expect(confirm).toBeDisabled();

  positionId = "2";
  rerender(page());
  expect(within(modal).queryByText("GNOT/GNOT")).not.toBeInTheDocument();
  await act(async () => { resumePage.resolve(); });
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(removeLiquidity).not.toHaveBeenCalled();

  positionId = "1";
  rerender(page());
  expect(confirm).toBeDisabled();
  expect(within(modal).queryByText("GNOT/GNOT")).not.toBeInTheDocument();
});

it("resets selection when the account, pool, or URL target changes", async () => {
  positions = [makePosition(1, false), makePosition(2, false, "other"), makePosition(3, false, "other", "next")];
  const { rerender } = render(page(), { wrapper: Providers });
  await screen.findByText("common:select_all (0/1)");
  fireEvent.click(checkbox(1));
  wallet.account.address = "other";
  rerender(page());
  await waitFor(() => expect(checkbox(2)).not.toBeNull());
  expect(checkbox(2)).not.toBeChecked();
  fireEvent.click(checkbox(2));
  poolPath = "next";
  rerender(page());
  await waitFor(() => expect(checkbox(3)).not.toBeNull());
  expect(checkbox(3)).not.toBeChecked();
  positionId = "3";
  rerender(page());
  await waitFor(() => expect(checkbox(3)).toBeChecked());
});
