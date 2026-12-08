import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
let mockError: boolean;
let mockLinked: TestPosition | undefined;
let mockVersion: number;
let mockPageCache: Map<string, TestPosition[]>;
let mockRemovals: { txHash: string; lpTokenId: string; poolPath: string; liquidity: string; indexedAt: null }[];
const mockQueryClient = { getQueryData: jest.fn(() => mockRemovals) };
const mockOpenModal = jest.fn();
const mockGetAll = jest.fn();
const mockPositionOptions = jest.fn();
const mockRefetch = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQueryClient: () => mockQueryClient,
}));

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
  useGnoswapContext: () => ({ positionRepository: {
    getAllPositionsByAddress: mockGetAll,
    getPositionById: async (id: string) => mockPositions.find(position => position.lpTokenId === id),
  } }),
}));
jest.mock("@hooks/pool/data/use-pool-data", () => ({
  usePoolData: () => ({ pools: mockPools, isFetchedPools: true }),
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
      hasPositionData: mockFetched,
      isError: mockError,
      loading: !mockFetched && !mockError,
      refetch: mockRefetch,
    };
  },
}));
jest.mock("@query/positions", () => ({
  useGetPositionById: () => ({ data: mockLinked, isFetching: false }),
  useMakePoolPositions: (positions: unknown[]) => ({ data: positions }),
}));
jest.mock("@models/position/mapper/position-mapper", () => ({
  PositionMapper: { makePoolPosition: (position: object, pool: object) => ({ ...position, pool }) },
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
      {props.isError && <span role="alert">Error</span>}
      {props.isEmpty && <span data-testid="empty">Empty</span>}
      <button disabled={props.isSelectingAll} onClick={props.submitPosition}>Stake</button>
    </>
  );
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPositions = makePositions(45);
  mockPoolPath = null;
  mockId = null;
  mockAddress = "wallet";
  mockChain = "chain";
  mockFetched = true;
  mockError = false;
  mockLinked = undefined;
  mockRemovals = [];
  mockVersion = 0;
  mockPageCache = new Map();
  mockGetAll.mockImplementation(async () => {
    const positions = mockPositions.filter(position => !mockPoolPath || position.poolPath === mockPoolPath);
    return { positions, totalCount: positions.length };
  });
});

const page = () => <StakePositionContainer onOpenVideoGuide={jest.fn()} />;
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

it("selects an off-page position link without fetching every page and does not reselect after unchecking", () => {
  mockId = "22";
  mockLinked = mockPositions[21];
  const { rerender } = render(page());
  expect(screen.getByTestId("selected")).toHaveTextContent("22");
  expect(mockGetAll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Page 2"));
  expect(screen.getByLabelText("position 22")).toBeChecked();
  fireEvent.click(screen.getByLabelText("position 22"));
  rerender(page());
  expect(screen.getByLabelText("position 22")).not.toBeChecked();
});

it.each(["wrong owner", "wrong pool", "closed", "staked"])("rejects a linked position with %s", reason => {
  mockPoolPath = "pool";
  mockId = "22";
  mockLinked = { ...mockPositions[21], poolPath: "pool" };
  if (reason === "wrong owner") mockLinked.owner = "another-wallet";
  if (reason === "wrong pool") mockLinked.poolPath = "other";
  if (reason === "closed") mockLinked.closed = true;
  if (reason === "staked") mockLinked.staked = true;
  render(page());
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

it("does not preselect a position link awaiting confirmed removal", () => {
  mockId = "22";
  mockLinked = mockPositions[21];
  mockRemovals = [{ txHash: "tx", lpTokenId: "22", poolPath: "other", liquidity: "1", indexedAt: null }];
  render(page());
  expect(screen.getByTestId("selected")).toBeEmptyDOMElement();
});
