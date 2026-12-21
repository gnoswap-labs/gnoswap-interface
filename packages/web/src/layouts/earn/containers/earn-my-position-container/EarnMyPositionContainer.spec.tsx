import { fireEvent, render, screen } from "@testing-library/react";

import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import EarnMyPositionContainer from "./EarnMyPositionContainer";

const mockRefetch = jest.fn();
const mockMovePage = jest.fn();
jest.mock("jotai", () => ({ ...jest.requireActual("jotai"), useAtom: () => [false, jest.fn()], useAtomValue: () => "light" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePage: mockMovePage }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ width: 1280 }) }));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: jest.fn() }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: { address: "owner" }, switchNetwork: jest.fn() }),
}));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({ useConnectWalletModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@query/address", () => ({ useGetUsernameByAddress: () => ({ data: "" }) }));
jest.mock("@query/pools/use-get-pool-page", () => ({ useGetPoolPage: jest.fn(() => ({})) }));
jest.mock("@services/converters/position", () => ({ PositionConverter: { convertPositions: (positions: unknown) => positions } }));
jest.mock("../../components/earn-my-positions/EarnMyPositions", () => ({
  __esModule: true,
  default: ({ positions, loading, fetched, highestApr, availableStake, movePoolDetail }: {
    positions: Array<{ id: number; poolPath: string }>; loading: boolean; fetched: boolean; highestApr: number;
    availableStake: boolean; movePoolDetail: (poolPath: string, positionId: number) => void;
  }) => (
    <div data-testid="positions" data-loading={String(loading)} data-fetched={String(fetched)} data-apr={highestApr}>
      {positions.map(position => (
        <button key={position.id} type="button" onClick={() => movePoolDetail(position.poolPath, position.id)}>
          {position.poolPath}
        </button>
      ))}
      <button type="button" disabled={!availableStake}>stake</button>
    </div>
  ),
}));

const mockUsePositionData = jest.mocked(usePositionData);
const countResult = { isFetchedPosition: true, totalPositionCount: 1 };
const position = { id: 101, poolPath: "pool-101", closed: false, positionUsdValue: "1" };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useGetPoolPage).mockReturnValue({} as ReturnType<typeof useGetPoolPage>);
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? countResult
    : {
      isError: false, hasPositionData: true, isPositionDataAvailable: true, isFetchedPosition: true,
      isFetchingWithoutData: false, loading: false, positions: [position], totalPositionCount: 1, refetch: mockRefetch,
    }) as unknown as ReturnType<typeof usePositionData>);
});

it("shows a held position outside the first pool page without fetching unrelated pool data", () => {
  render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByTestId("positions")).toHaveTextContent("pool-101");
  expect(mockUsePositionData.mock.calls.filter(([options]) => options?.includePoolDetails === false)).toHaveLength(2);
  expect(jest.mocked(useGetPoolPage)).toHaveBeenCalledWith(
    expect.objectContaining({ limit: 1, sortBy: "apr", sortDir: "desc" }),
    expect.objectContaining({ enabled: false }),
  );
});

it("offers a retry when position or pool detail data is unavailable", () => {
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? countResult
    : {
      isError: true, hasPositionData: true, isPositionDataAvailable: false, isFetchedPosition: false,
      isFetchingWithoutData: false, loading: false, positions: [], totalPositionCount: 1, refetch: mockRefetch,
    }) as unknown as ReturnType<typeof usePositionData>);
  render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(mockRefetch).toHaveBeenCalledTimes(1);
});

it("keeps cached positions visible and offers retry after a background failure", () => {
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? countResult
    : {
      isError: true, hasPositionData: true, isPositionDataAvailable: true, isFetchedPosition: true,
      isFetchingWithoutData: false, loading: false, positions: [position], totalPositionCount: 1, refetch: mockRefetch,
    }) as never);
  render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByTestId("positions")).toHaveTextContent("pool-101");
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(mockRefetch).toHaveBeenCalledTimes(1);
});

it("shows available rows and retry while disabling bulk stake until all pool details recover", () => {
  const recoveredPosition = { id: 102, poolPath: "pool-102", closed: false, positionUsdValue: "2" };
  let incomplete = true;
  mockRefetch.mockImplementationOnce(() => { incomplete = false; });
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? { ...countResult, totalPositionCount: 2 }
    : {
      isError: incomplete, hasPositionData: true, isPositionDataAvailable: !incomplete,
      isFetchedPosition: !incomplete, isFetchingWithoutData: false, loading: false,
      positions: incomplete ? (options?.allowPartialPoolDetails ? [position] : []) : [position, recoveredPosition],
      totalPositionCount: 2, refetch: mockRefetch,
    }) as never);

  const { rerender } = render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByRole("button", { name: "pool-101" })).toBeInTheDocument();
  expect(screen.getByTestId("positions")).toHaveAttribute("data-fetched", "false");
  expect(screen.getByTestId("positions")).toHaveAttribute("data-loading", "false");
  expect(screen.getByRole("button", { name: "stake" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  fireEvent.click(screen.getByRole("button", { name: "pool-101" }));
  expect(mockMovePage).toHaveBeenCalledWith("POOL", expect.any(Object), 101);

  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(mockRefetch).toHaveBeenCalledTimes(1);
  rerender(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByRole("button", { name: "pool-101" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "pool-102" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "stake" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("waits for the highest APR before rendering the empty position state", () => {
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? { isFetchedPosition: true, totalPositionCount: 0 }
    : {
      isError: false, hasPositionData: true, isPositionDataAvailable: true, isFetchedPosition: true,
      isFetchingWithoutData: false, loading: false, positions: [], totalPositionCount: 0, refetch: mockRefetch,
    }) as unknown as ReturnType<typeof usePositionData>);
  jest.mocked(useGetPoolPage).mockReturnValue({ isLoading: true } as ReturnType<typeof useGetPoolPage>);
  const { rerender } = render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByTestId("positions")).toHaveAttribute("data-loading", "true");
  expect(jest.mocked(useGetPoolPage)).toHaveBeenCalledWith(expect.anything(), { enabled: true });

  jest.mocked(useGetPoolPage).mockReturnValue({
    data: { items: [{ totalApr: 42 }], totalCount: 1 }, isLoading: false,
  } as unknown as ReturnType<typeof useGetPoolPage>);
  rerender(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByTestId("positions")).toHaveAttribute("data-loading", "false");
  expect(screen.getByTestId("positions")).toHaveAttribute("data-apr", "42");
});

it("offers a retry instead of a fabricated APR when the highest-APR request fails", () => {
  const refetchApr = jest.fn();
  mockUsePositionData.mockImplementation(options => (options?.includePoolDetails === false
    ? { isFetchedPosition: true, totalPositionCount: 0 }
    : {
      isError: false, hasPositionData: true, isPositionDataAvailable: true, isFetchedPosition: true,
      isFetchingWithoutData: false, loading: false, positions: [], totalPositionCount: 0, refetch: mockRefetch,
    }) as unknown as ReturnType<typeof usePositionData>);
  jest.mocked(useGetPoolPage).mockReturnValue({
    isError: true, isLoading: false, refetch: refetchApr,
  } as unknown as ReturnType<typeof useGetPoolPage>);
  render(<EarnMyPositionContainer onOpenVideoGuide={jest.fn()} />);
  expect(screen.getByTestId("positions")).toHaveAttribute("data-fetched", "false");
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(refetchApr).toHaveBeenCalledTimes(1);
});
