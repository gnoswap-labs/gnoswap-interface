import { fireEvent, isInaccessible, render, screen } from "@testing-library/react";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import { usePositionData } from "@hooks/pool/data/use-position-data";

import WalletPositionCardListContainer from "./WalletPositionCardListContainer";

const mockMovePageWithPoolPath = jest.fn();

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("jotai", () => ({
  ...jest.requireActual("jotai"),
  useAtomValue: () => "light",
}));

jest.mock("@components/common/my-position-card-list/MyPositionCardList", () => ({
  __esModule: true,
  default: ({ address, positions, movePoolDetail }: {
    address?: string; positions: Array<{ poolPath: string }>; movePoolDetail: (poolPath: string) => void;
  }) => (
    <div data-testid="my-position-card-list" data-address={address}>
      {positions.map(position => (
        <button key={position.poolPath} type="button" onClick={() => movePoolDetail(position.poolPath)}>
          {position.poolPath}
        </button>
      ))}
    </div>
  ),
}));

jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({
    getPoolPath: jest.fn(),
    movePageWithPoolPath: mockMovePageWithPoolPath,
  }),
}));

jest.mock("@hooks/common/use-window-size", () => {
  const size = { width: 1200, handleBreakpoint: jest.fn() };
  return {
    useWindowSize: () => size,
  };
});


jest.mock("@hooks/pool/data/use-position-data", () => ({
  usePositionData: jest.fn(),
}));


jest.mock("@hooks/wallet/data/use-wallet", () => {
  const wallet = { connected: true, account: { address: "g1recipient" } };
  return {
    useWallet: () => wallet,
  };
});

jest.mock("@services/converters/position", () => ({
  PositionConverter: {
    convertPositions: jest.fn(positions => positions),
  },
}));

const mockUsePositionData = usePositionData as jest.Mock;

describe("WalletPositionCardListContainer", () => {
  beforeEach(() => {
    mockUsePositionData.mockReturnValue({
      isFetchedPosition: true,
      isPositionDataAvailable: true,
      loading: false,
      positions: [],
      totalPositionCount: 0,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("shows an empty state when the fetched filter contains no positions", () => {
    render(
      <GnoswapThemeProvider>
        <WalletPositionCardListContainer isClosed={false} />
      </GnoswapThemeProvider>,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("common:noDataFound");
    expect(isInaccessible(status)).toBe(false);
    const icon = status.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(isInaccessible(icon!)).toBe(true);
    expect(screen.queryByTestId("my-position-card-list")).not.toBeInTheDocument();
  });

  it.each([
    { isPositionDataAvailable: false, loading: true, totalPositionCount: 0 },
    { isPositionDataAvailable: true, loading: true, totalPositionCount: 0 },
    { isPositionDataAvailable: true, loading: false, totalPositionCount: 15 },
  ])("does not show an empty state for unavailable, loading, or nonempty data: %j", positionData => {
    mockUsePositionData.mockReturnValue({ positions: [], ...positionData });

    render(
      <GnoswapThemeProvider>
        <WalletPositionCardListContainer isClosed={true} />
      </GnoswapThemeProvider>,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByTestId("my-position-card-list")).toBeInTheDocument();
    expect(screen.getByTestId("my-position-card-list")).toHaveAttribute("data-address", "g1recipient");
  });

  it("renders a position whose pool is outside the first pool page", () => {
    mockUsePositionData.mockReturnValue({
      isPositionDataAvailable: true,
      loading: false,
      positions: [{ id: 101, poolPath: "pool-101", closed: false, positionUsdValue: "1" }],
      totalPositionCount: 1,
    });

    render(<GnoswapThemeProvider><WalletPositionCardListContainer isClosed={false} /></GnoswapThemeProvider>);
    expect(screen.getByTestId("my-position-card-list")).toHaveTextContent("pool-101");
  });

  it("offers a retry rather than an empty state when position or pool data fails", () => {
    const refetch = jest.fn();
    mockUsePositionData.mockReturnValue({
      isError: true, isPositionDataAvailable: false, loading: false, positions: [], totalPositionCount: 0, refetch,
    });
    render(<GnoswapThemeProvider><WalletPositionCardListContainer isClosed={false} /></GnoswapThemeProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps cached rows and offers a retry after a background refresh fails", () => {
    const refetch = jest.fn();
    mockUsePositionData.mockReturnValue({
      isError: true, isPositionDataAvailable: true, loading: false,
      positions: [{ id: 101, poolPath: "pool-101", closed: false, positionUsdValue: "1" }],
      totalPositionCount: 1, refetch,
    });
    render(<GnoswapThemeProvider><WalletPositionCardListContainer isClosed={false} /></GnoswapThemeProvider>);
    expect(screen.getByTestId("my-position-card-list")).toHaveTextContent("pool-101");
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows available rows with retry and restores the other pool after recovery", () => {
    const healthy = { id: 101, poolPath: "pool-101", closed: false, positionUsdValue: "1" };
    const recovered = { id: 102, poolPath: "pool-102", closed: false, positionUsdValue: "2" };
    let incomplete = true;
    const refetch = jest.fn(() => { incomplete = false; });
    mockUsePositionData.mockImplementation(options => ({
      isError: incomplete,
      isPositionDataAvailable: !incomplete,
      loading: false,
      positions: incomplete ? (options?.allowPartialPoolDetails ? [healthy] : []) : [healthy, recovered],
      totalPositionCount: 2,
      refetch,
    }));

    const { rerender } = render(<GnoswapThemeProvider><WalletPositionCardListContainer isClosed={false} /></GnoswapThemeProvider>);
    expect(screen.getByRole("button", { name: "pool-101" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "pool-101" }));
    expect(mockMovePageWithPoolPath).toHaveBeenCalledWith("POOL", "pool-101");

    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    rerender(<GnoswapThemeProvider><WalletPositionCardListContainer isClosed={false} /></GnoswapThemeProvider>);
    expect(screen.getByRole("button", { name: "pool-101" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "pool-102" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
