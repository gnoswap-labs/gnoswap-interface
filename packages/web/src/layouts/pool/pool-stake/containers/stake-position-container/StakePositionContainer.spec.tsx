import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { confirmedPositionRemovalsKey } from "@utils/position-removal-cache";
import type StakePosition from "../../components/stake-position/StakePosition";
import StakePositionContainer from "./StakePositionContainer";

interface TestPosition {
  id: number;
  lpTokenId: string;
  owner: string;
  poolPath: string;
  staked: boolean;
  closed: boolean;
  pool: { poolPath: string; tokenA: { path: string }; tokenB: { path: string } };
}

const mockPools = ["pool", "other"].map(poolPath => ({
  poolPath,
  tokenA: { path: `${poolPath}/a` },
  tokenB: { path: `${poolPath}/b` },
}));
const makePositions = (count: number) => Array.from({ length: count }, (_, index) => ({
  id: index + 1,
  lpTokenId: String(index + 1),
  owner: "wallet",
  poolPath: index % 2 ? "other" : "pool",
  staked: false,
  closed: false,
  pool: mockPools[index % 2],
}));
let mockPositions: TestPosition[];
let mockPoolPath: string | null;
let mockId: string | null;
let mockAddress: string | undefined;
let mockChain: string;
let mockFetched: boolean;
let mockHasPositionData: boolean | undefined;
let mockError: boolean;
let mockLinked: TestPosition | undefined;
let mockVersion: number;
let mockPageCache: Map<string, TestPosition[]>;
let mockRemovals: { txHash: string; lpTokenId: string; poolPath: string; liquidity: string; indexedAt: null }[];
let mockQueryClient: QueryClient;
const mockOpenModal = jest.fn();
const mockGetAll = jest.fn();
const mockPositionOptions = jest.fn();
const mockRefetch = jest.fn();
const mockGetPool = jest.fn();
const mockGetById = jest.fn();

jest.mock("@hooks/common/use-custom-router", () => () => ({
  getPoolPath: () => mockPoolPath,
  getPositionId: () => mockId,
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    connected: !!mockAddress,
    account: mockAddress ? { address: mockAddress } : null,
    currentChainId: mockChain,
    connectAccount: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { getAllPositionsByAddress: mockGetAll, getPositionById: mockGetById },
    poolRepository: { getPoolDetailByPoolPath: mockGetPool },
  }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({
  usePositionData: (options: { page: number; poolPath?: string }) => {
    mockPositionOptions(options);
    const key = `${mockVersion}-${mockAddress}-${options.poolPath}-${options.page}`;
    const filtered = mockPositions.filter(position => !options.poolPath || position.poolPath === options.poolPath);
    if (!mockPageCache.has(key)) mockPageCache.set(key, filtered.slice((options.page - 1) * 20, options.page * 20));
    return {
      positions: mockFetched ? mockPageCache.get(key) : [],
      totalPositionCount: filtered.length,
      isFetchedPosition: mockFetched,
      hasPositionData: mockHasPositionData ?? mockFetched,
      isError: mockError,
      loading: !mockFetched && !mockError,
      refetch: mockRefetch,
    };
  },
}));
jest.mock("@query/positions", () => ({
  useGetPositionById: jest.requireActual("@query/positions/use-get-position-by-id").useGetPositionById,
  useMakePoolPositions: jest.requireActual("@query/positions/use-make-pool-positions").useMakePoolPositions,
}));
jest.mock("@models/position/mapper/position-mapper", () => ({
  PositionMapper: { makePoolPosition: jest.fn((position: object, pool: object) => ({ ...position, pool })) },
}));
jest.mock("@services/converters/position", () => ({
  PositionConverter: { convertPositions: (value: unknown) => value },
}));
jest.mock("@hooks/pool/ui/use-stake-position-modal", () => ({
  useStakePositionModal: ({ selectedIds }: { selectedIds: string[] }) => ({
    openModal: () => mockOpenModal(selectedIds),
  }),
}));
jest.mock("../../components/stake-position/StakePosition", () => function MockStakePosition(
  props: React.ComponentProps<typeof StakePosition>,
) {
  return (
    <>
      {props.unstakedPositions.map(({ lpTokenId }) => (
        <input key={lpTokenId} aria-label={`position ${lpTokenId}`} type="checkbox" checked={props.checkedList.includes(lpTokenId)}
          disabled={props.isSelectingAll} onChange={event => props.onCheckedItem(event.target.checked, lpTokenId)} />
      ))}
      <input aria-label="All" type="checkbox" checked={props.checkedAll} disabled={props.isSelectingAll}
        onChange={event => props.onCheckedAll(event.target.checked)} />
      <span data-testid="selected">{props.selectedPositions.map(position => position.lpTokenId).join(",")}</span>
      <span data-testid="pages">{props.currentPage}/{props.totalPages}</span>
      {Array.from({ length: props.totalPages }, (_, index) => (
        <button key={index} onClick={() => props.onPageChange(index + 1)}>{`Page ${index + 1}`}</button>
      ))}
      {props.isError && <span role="alert">Error <button onClick={props.onRetry}>Retry</button></span>}
      {props.isEmpty && <span data-testid="empty">Empty</span>}
      <button disabled={props.isSelectingAll} onClick={props.submitPosition}>Stake</button>
    </>
  );
});

beforeEach(() => {
  mockQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
  jest.clearAllMocks();
  mockPositions = makePositions(45);
  mockPoolPath = null;
  mockId = null;
  mockAddress = "wallet";
  mockChain = "chain";
  mockFetched = true;
  mockHasPositionData = undefined;
  mockError = false;
  mockLinked = undefined;
  mockRemovals = [];
  mockVersion = 0;
  mockPageCache = new Map();
  mockGetPool.mockReset();
  mockGetPool.mockImplementation(async (path: string) => mockPools.find(pool => pool.poolPath === path));
  mockGetById.mockReset();
  mockGetById.mockImplementation(async (id: string) =>
    id === mockId && mockLinked ? mockLinked : mockPositions.find(position => position.lpTokenId === id));
  mockGetAll.mockImplementation(async () => {
    const positions = mockPositions.filter(position => !mockPoolPath || position.poolPath === mockPoolPath);
    return { positions, totalCount: positions.length };
  });
});

const page = () => {
  if (mockAddress) {
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey(mockChain, mockAddress), mockRemovals);
  }
  return <QueryClientProvider client={mockQueryClient}><StakePositionContainer onOpenVideoGuide={jest.fn()} /></QueryClientProvider>;
};
it("requests one filtered server page, preserving mixed-pool selection across pages", async () => {
  render(page());
  expect(mockPositionOptions).toHaveBeenLastCalledWith(expect.objectContaining({
    address: "wallet", page: 1, limit: 20, withClosed: false, withAvailableStake: true, staked: false,
  }));
  expect(mockPositionOptions.mock.lastCall?.[0]).not.toHaveProperty("fetchAll", true);
  expect(mockGetAll).not.toHaveBeenCalled();
  expect(screen.getByTestId("pages")).toHaveTextContent("1/3");
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByText("Page 2"));
  expect(mockPositionOptions).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 20 }));
  fireEvent.click(screen.getByLabelText("position 22"));
  fireEvent.click(screen.getByText("Stake"));
  await waitFor(() => expect(mockOpenModal).toHaveBeenLastCalledWith(["1", "22"]));
  fireEvent.click(screen.getByText("Page 1"));
  expect(screen.getByLabelText("position 1")).toBeChecked();
  expect(screen.getByTestId("selected")).toHaveTextContent("1,22");
});

it("removes only the now-staked off-page item before opening confirmation", async () => {
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByText("Page 2"));
  fireEvent.click(screen.getByLabelText("position 22"));
  mockPositions[0].staked = true;
  fireEvent.click(screen.getByText("Stake"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(mockOpenModal).not.toHaveBeenCalled();
  expect(screen.getByTestId("selected").textContent).toBe("22");
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).toHaveBeenCalledWith(["22"]);
});

it("fetches all pages only for global Select All and permits clearing them", async () => {
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(screen.getByLabelText("All")).toBeChecked());
  expect(mockGetAll).toHaveBeenCalledTimes(1);
  expect(mockGetAll).toHaveBeenCalledWith("wallet", {
    poolPath: undefined, withClosed: false, withAvailableStake: true, staked: false,
  });
  fireEvent.click(screen.getByText("Page 3"));
  expect(screen.getByLabelText("position 45")).toBeChecked();
  fireEvent.click(screen.getByText("Stake"));
  await waitFor(() => expect(mockOpenModal.mock.lastCall?.[0]).toHaveLength(45));
  fireEvent.click(screen.getByLabelText("All"));
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});

it("keeps the previous selection and reports a failed global scan", async () => {
  mockGetAll.mockRejectedValueOnce(new Error("network"));
  jest.spyOn(console, "error").mockImplementation(() => {});
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).toHaveBeenLastCalledWith(["1"]);
  jest.restoreAllMocks();
});

it("scopes the page and global selection to the requested pool", async () => {
  mockPoolPath = "pool";
  render(page());
  expect(screen.getByTestId("pages")).toHaveTextContent("1/2");
  expect(mockPositionOptions).toHaveBeenLastCalledWith(expect.objectContaining({ poolPath: "pool", page: 1 }));
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(screen.getByLabelText("All")).toBeChecked());
  expect(mockGetAll).toHaveBeenCalledWith("wallet", expect.objectContaining({ poolPath: "pool" }));
  fireEvent.click(screen.getByText("Stake"));
  await waitFor(() => expect(mockOpenModal.mock.lastCall?.[0]).toHaveLength(23));
});

it("selects an off-page position link without fetching every page and does not reselect after unchecking", async () => {
  mockId = "22";
  mockLinked = mockPositions[21];
  const { rerender } = render(page());
  await waitFor(() => expect(screen.getByTestId("selected")).toHaveTextContent("22"));
  expect(mockGetAll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Page 2"));
  expect(screen.getByLabelText("position 22")).toBeChecked();
  fireEvent.click(screen.getByLabelText("position 22"));
  rerender(page());
  expect(screen.getByLabelText("position 22")).not.toBeChecked();
});

it.each(["wrong owner", "wrong pool", "closed", "staked"])("rejects a linked position with %s", async reason => {
  mockPoolPath = "pool";
  mockId = "22";
  mockLinked = { ...mockPositions[21], poolPath: "pool" };
  if (reason === "wrong owner") mockLinked.owner = "another-wallet";
  if (reason === "wrong pool") mockLinked.poolPath = "other";
  if (reason === "closed") mockLinked.closed = true;
  if (reason === "staked") mockLinked.staked = true;
  render(page());
  await waitFor(() => expect(jest.requireMock("@models/position/mapper/position-mapper").PositionMapper.makePoolPosition).toHaveBeenCalled());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});

it("resets page and selection on account, network, or pool changes", () => {
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByText("Page 2"));
  mockAddress = "another-wallet";
  rerender(page());
  expect(screen.getByTestId("pages")).toHaveTextContent("1/3");
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
  fireEvent.click(screen.getByLabelText("position 1"));
  mockChain = "another-chain";
  rerender(page());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
  fireEvent.click(screen.getByLabelText("position 1"));
  mockPoolPath = "pool";
  rerender(page());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});

it("clamps the current page when the total shrinks", () => {
  const { rerender } = render(page());
  fireEvent.click(screen.getByText("Page 3"));
  mockPositions = mockPositions.slice(0, 20);
  mockVersion++;
  rerender(page());
  expect(screen.getByTestId("pages")).toHaveTextContent("1/1");
});

it("does not apply a Select All response after the account changes", async () => {
  const { promise, resolve } = Promise.withResolvers<{ positions: TestPosition[]; totalCount: number }>();
  mockGetAll.mockReturnValueOnce(promise);
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("All"));
  mockAddress = "another-wallet";
  rerender(page());
  resolve({ positions: mockPositions, totalCount: mockPositions.length });
  await waitFor(() => expect(screen.getByTestId("selected")).toBeEmptyDOMElement());
});

it.each([[0, "1/1"], [20, "1/1"], [21, "1/2"]])(
  "uses the server total for %i positions",
  (count, expectedPages) => {
    mockPositions = makePositions(count);
    render(page());
    expect(screen.getByTestId("pages")).toHaveTextContent(expectedPages);
    expect(Boolean(screen.queryByTestId("empty"))).toBe(count === 0);
  },
);

it("does not show an empty state for a failed page request", () => {
  mockFetched = false;
  mockError = true;
  render(page());
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByTestId("empty")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Retry"));
  expect(mockRefetch).toHaveBeenCalled();
});

it("reports and retries a pool detail error even when the position page was fetched", () => {
  mockFetched = false;
  mockHasPositionData = true;
  mockError = true;
  render(page());
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByText("Retry"));
  expect(mockRefetch).toHaveBeenCalled();
});

it("retries an unavailable off-page position without losing the selection", async () => {
  mockGetById.mockRejectedValueOnce(new Error("position unavailable"));
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByText("Page 2"));
  fireEvent.click(screen.getByText("Stake"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(mockOpenModal).toHaveBeenCalledWith(["1"]));
});

it("rejects incomplete Select All results without losing manual selection", async () => {
  mockGetAll.mockResolvedValueOnce({ positions: mockPositions.slice(0, 20), totalCount: 45 });
  jest.spyOn(console, "error").mockImplementation(() => {});
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  jest.restoreAllMocks();
});

it("keeps distinct LP token IDs that cannot be represented uniquely as numbers", () => {
  mockPositions = [
    { ...mockPositions[0], id: Number("9007199254740992"), lpTokenId: "9007199254740992" },
    { ...mockPositions[1], id: Number("9007199254740993"), lpTokenId: "9007199254740993" },
  ];
  render(page());
  fireEvent.click(screen.getByLabelText("position 9007199254740992"));
  fireEvent.click(screen.getByLabelText("position 9007199254740993"));
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).toHaveBeenLastCalledWith(["9007199254740992", "9007199254740993"]);
});

it("does not select positions awaiting confirmed removal when selecting all", async () => {
  mockRemovals = [{ txHash: "tx", lpTokenId: "22", poolPath: "other", liquidity: "1", indexedAt: null }];
  render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  fireEvent.click(screen.getByText("Stake"));
  await waitFor(() => expect(mockOpenModal.mock.lastCall?.[0]).toHaveLength(44));
  expect(mockOpenModal.mock.lastCall?.[0]).not.toContain("22");
});

it("excludes removals confirmed while Select All waits for pool details", async () => {
  const { promise, resolve } = Promise.withResolvers<typeof mockPools[number]>();
  mockGetPool.mockImplementation(async (path: string) => path === "other" ? promise : mockPools[0]);
  render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(mockGetPool).toHaveBeenCalledWith("other", expect.anything()));
  act(() => {
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), [
      { txHash: "tx", lpTokenId: "22", poolPath: "other", liquidity: "1", indexedAt: null },
    ]);
  });
  await act(async () => { resolve(mockPools[1]); await promise; });
  await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  const selected = screen.getByTestId("selected").textContent!.split(",");
  expect(selected).toHaveLength(44);
  expect(selected).not.toContain("22");
});

it("retains a removal cleared while the Select All request is pending", async () => {
  mockPositions = makePositions(21);
  const snapshot = mockPositions;
  const { promise, resolve } = Promise.withResolvers<{ positions: TestPosition[]; totalCount: number }>();
  mockGetAll.mockReturnValueOnce(promise);
  render(page());
  fireEvent.click(screen.getByLabelText("All"));
  act(() => {
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), [
      { txHash: "tx", lpTokenId: "21", poolPath: "pool", liquidity: "1", indexedAt: null },
    ]);
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), []);
  });
  await act(async () => { resolve({ positions: snapshot, totalCount: 21 }); await promise; });
  await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(20);
  expect(screen.getByTestId("selected").textContent!.split(",")).not.toContain("21");
});

it("retains removal evidence after reconciliation clears the marker while pool details are pending", async () => {
  mockPositions = makePositions(21);
  mockPositions[20].poolPath = "other";
  mockPositions[20].pool = mockPools[1];
  const { promise, resolve } = Promise.withResolvers<typeof mockPools[number]>();
  mockGetPool.mockImplementation(async (path: string) => path === "other" ? promise : mockPools[0]);
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(mockGetPool).toHaveBeenCalledWith("other", expect.anything()));
  act(() => {
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), [
      { txHash: "tx", lpTokenId: "21", poolPath: "other", liquidity: "1", indexedAt: null },
    ]);
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), []);
    mockPositions = mockPositions.slice(0, 20);
    mockVersion++;
    rerender(page());
  });
  await act(async () => { resolve(mockPools[1]); await promise; });
  await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(20);
  expect(screen.getByTestId("selected").textContent!.split(",")).not.toContain("21");
});

it("does not carry pending removal evidence into a new network scope", async () => {
  mockPositions = makePositions(21);
  const { promise, resolve } = Promise.withResolvers<typeof mockPools[number]>();
  mockGetPool.mockImplementation(async (path: string) => path === "other" ? promise : mockPools[0]);
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(mockGetPool).toHaveBeenCalledWith("other", expect.anything()));
  act(() => {
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), [
      { txHash: "tx", lpTokenId: "21", poolPath: "pool", liquidity: "1", indexedAt: null },
    ]);
    mockQueryClient.setQueryData(confirmedPositionRemovalsKey("chain", "wallet"), []);
  });
  mockChain = "another-chain";
  rerender(page());
  fireEvent.click(screen.getByLabelText("All"));
  await act(async () => { resolve(mockPools[1]); await promise; });
  await waitFor(() => expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(21));
  expect(screen.getByTestId("selected").textContent!.split(",")).toContain("21");
});

it("does not preselect a position link awaiting confirmed removal", async () => {
  mockId = "22";
  mockLinked = mockPositions[21];
  mockRemovals = [{ txHash: "tx", lpTokenId: "22", poolPath: "other", liquidity: "1", indexedAt: null }];
  render(page());
  await waitFor(() => expect(jest.requireMock("@models/position/mapper/position-mapper").PositionMapper.makePoolPosition).toHaveBeenCalled());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});

it("loads only the pools in the complete selection and retains server ordering", async () => {
  mockPositions = [...mockPositions.slice(20, 24), ...mockPositions.slice(0, 3)];
  render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(screen.getByLabelText("All")).toBeChecked());
  expect(mockGetPool.mock.calls.map(([path]) => path).sort()).toEqual(["other", "pool"]);
  expect(screen.getByTestId("selected")).toHaveTextContent("21,22,23,24,1,2,3");
});

it("keeps the manual selection when a pool detail is missing from Select All", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockPositions = makePositions(21);
  mockGetPool.mockImplementation(async (path: string) => {
    if (path === "other") {
      throw Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
    }
    return mockPools[0];
  });
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(1);
  error.mockRestore();
});

it("retries a transient missing off-page pool before applying Select All", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockPositions = makePositions(21).map((position, index) => ({
    ...position,
    poolPath: index < 20 ? "pool" : "other",
    pool: mockPools[index < 20 ? 0 : 1],
  }));
  mockGetPool.mockImplementation(async (path: string) => {
    if (path === "other") {
      throw Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
    }
    return mockPools[0];
  });
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  expect(mockGetPool.mock.calls.filter(([path]) => path === "other")).toHaveLength(1);

  const { promise, resolve } = Promise.withResolvers<typeof mockPools[number]>();
  mockGetPool.mockImplementation(async (path: string) => path === "other" ? promise : mockPools[0]);
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(mockGetPool.mock.calls.filter(([path]) => path === "other")).toHaveLength(2));
  expect(screen.getByLabelText("All")).toBeDisabled();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(1);
  await act(async () => { resolve(mockPools[1]); await promise; });
  await waitFor(() => expect(screen.getByLabelText("All")).toBeChecked());
  expect(screen.getByTestId("selected").textContent!.split(",")).toHaveLength(21);
  expect(mockGetPool.mock.calls.filter(([path]) => path === "other")).toHaveLength(2);
  error.mockRestore();
});

it("keeps the manual selection and retries an off-page pool detail failure", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockGetPool.mockImplementation(async (path: string) => {
    if (path === "other") throw new Error("pool unavailable");
    return mockPools[0];
  });
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByLabelText("All"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  mockGetPool.mockImplementation(async (path: string) => mockPools.find(pool => pool.poolPath === path));
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(screen.getByLabelText("All")).toBeChecked());
  expect(screen.getByTestId("selected")).toHaveTextContent("1,2,3");
  expect(mockGetPool.mock.calls.filter(([path]) => path === "other")).toHaveLength(2);
  error.mockRestore();
});

it("retries a failed pool detail for an off-page position link", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockId = "22";
  mockLinked = mockPositions[21];
  mockGetPool.mockRejectedValueOnce(new Error("pool unavailable"));
  render(page());
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(screen.getByTestId("selected")).toHaveTextContent("22"));
  expect(mockGetAll).not.toHaveBeenCalled();
  error.mockRestore();
});

it("retries a missing linked pool explicitly, preserving manual selection across rejection and recovery", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockId = "22";
  mockLinked = mockPositions[21];
  const missing = Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } });
  mockGetPool.mockRejectedValue(missing);
  render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  expect(mockGetPool).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(mockGetPool).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("selected")).toHaveTextContent("1");

  mockGetPool.mockResolvedValue(mockPools[1]);
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(screen.getByTestId("selected")).toHaveTextContent("1,22"));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(mockGetAll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Page 2"));
  fireEvent.click(screen.getByLabelText("position 22"));
  expect(screen.getByTestId("selected")).toHaveTextContent("1");
  expect(screen.getByLabelText("position 22")).not.toBeChecked();
  error.mockRestore();
});

it("discards Select All while its off-page pool details are loading on another network", async () => {
  const { promise, resolve } = Promise.withResolvers<typeof mockPools[number]>();
  mockGetPool.mockImplementation(async (path: string) => path === "other" ? promise : mockPools[0]);
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("All"));
  await waitFor(() => expect(mockGetPool).toHaveBeenCalledWith("other", expect.anything()));
  mockChain = "another-chain";
  rerender(page());
  await act(async () => { resolve(mockPools[1]); await promise; });
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).not.toHaveBeenCalled();
});

it("retries a failed linked position request", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockId = "22";
  mockLinked = mockPositions[21];
  mockGetById.mockRejectedValueOnce(new Error("position unavailable"));
  render(page());
  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByText("Retry"));
  await waitFor(() => expect(screen.getByTestId("selected")).toHaveTextContent("22"));
  expect(mockGetById).toHaveBeenCalledTimes(2);
  error.mockRestore();
});

it("does not reuse a linked position from the previous network", async () => {
  mockId = "22";
  mockLinked = mockPositions[21];
  const { rerender } = render(page());
  await waitFor(() => expect(screen.getByTestId("selected")).toHaveTextContent("22"));
  const { promise, resolve } = Promise.withResolvers<TestPosition>();
  mockGetById.mockReturnValueOnce(promise);
  mockChain = "another-chain";
  rerender(page());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
  expect(mockGetById).toHaveBeenCalledTimes(2);
  await act(async () => { resolve({ ...mockPositions[21], owner: "other-wallet" }); await promise; });
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});

it("does not open confirmation when the network changes during off-page validation", async () => {
  const { promise, resolve } = Promise.withResolvers<TestPosition>();
  mockGetById.mockReturnValueOnce(promise);
  const { rerender } = render(page());
  fireEvent.click(screen.getByLabelText("position 1"));
  fireEvent.click(screen.getByText("Page 2"));
  fireEvent.click(screen.getByText("Stake"));
  await waitFor(() => expect(mockGetById).toHaveBeenCalledWith("1"));
  mockChain = "another-chain";
  rerender(page());
  await act(async () => { resolve(mockPositions[0]); await promise; });
  expect(mockOpenModal).not.toHaveBeenCalled();
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});
