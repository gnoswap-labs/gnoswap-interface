import { render, renderHook, screen } from "@testing-library/react";

import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useMakePoolPositions, useGetPositionsByAddress } from "@query/positions";
import { usePositionData } from "./use-position-data";


jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: jest.fn(),
}));

jest.mock("@query/positions", () => ({
  useGetPositionsByAddress: jest.fn(),
  useMakePoolPositions: jest.fn(),
}));

const mockUseWallet = useWallet as jest.Mock;
const mockUseGetPositionsByAddress = useGetPositionsByAddress as jest.Mock;
const mockUseMakePoolPositions = useMakePoolPositions as jest.Mock;

const previousPositions = [{ id: 1 }];

const PositionDataProbe = () => {
  const { isFetchedPosition, isPositionDataAvailable, positions, totalPositionCount } = usePositionData({
    withClosed: true,
  });

  return (
    <div>
      <span data-testid="is-fetched">{String(isFetchedPosition)}</span>
      <span data-testid="is-data-available">{String(isPositionDataAvailable)}</span>
      <span data-testid="position-count">{String(totalPositionCount)}</span>
      <span data-testid="mapped-position-count">{String(positions.length)}</span>
    </div>
  );
};

describe("usePositionData", () => {
  beforeEach(() => {
    mockUseWallet.mockReturnValue({ account: { address: "g1address" }, connected: true });
    mockUseGetPositionsByAddress.mockReturnValue({
      data: { positions: previousPositions, totalCount: 43 },
      isFetched: false,
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
    mockUseMakePoolPositions.mockImplementation(
      (positions: unknown[] | undefined, isFetched: boolean) => {
        return {
          data: isFetched ? positions ?? [] : [],
          isFetched,
          isLoading: false,
          isError: false,
          refetch: jest.fn(),
        };
      },
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("keeps previous positions available while a filtered query is transitioning", () => {
    render(<PositionDataProbe />);

    expect(screen.getByTestId("is-fetched")).toHaveTextContent("false");
    expect(screen.getByTestId("is-data-available")).toHaveTextContent("true");
    expect(screen.getByTestId("position-count")).toHaveTextContent("43");
    expect(screen.getByTestId("mapped-position-count")).toHaveTextContent("1");
    expect(mockUseMakePoolPositions).toHaveBeenCalledWith(previousPositions, true);
  });

  it("does not mark failed initial position data as available", () => {
    mockUseGetPositionsByAddress.mockReturnValue({
      data: undefined,
      isFetched: true,
      isLoading: false,
      isError: true,
      refetch: jest.fn(),
    });

    render(<PositionDataProbe />);

    expect(screen.getByTestId("is-fetched")).toHaveTextContent("false");
    expect(screen.getByTestId("is-data-available")).toHaveTextContent("false");
    expect(mockUseMakePoolPositions).toHaveBeenCalledWith([], false);
  });

  it.each([false, true])("forwards staked=%s and the caller's query options to the position query", staked => {
    const queryOption = { enabled: false, refetchInterval: false as const };
    renderHook(() => usePositionData({ poolPath: "pool", staked, queryOption }));
    expect(mockUseGetPositionsByAddress).toHaveBeenLastCalledWith(
      expect.objectContaining({ poolPath: "pool", staked }),
      queryOption,
    );
  });

  it("can retrieve counts without hydrating pool details", () => {
    const { result } = renderHook(() => usePositionData({ includePoolDetails: false }));
    expect(result.current.isPositionDataAvailable).toBe(true);
    expect(result.current.totalPositionCount).toBe(43);
    expect(mockUseMakePoolPositions).toHaveBeenCalledWith(previousPositions, false);
  });
});
