import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import IncentivizedPoolCardListContainer from "./IncentivizedPoolCardListContainer";

let mockPageState: "error" | "loading" | "success" | "shrink" = "error";
const mockRetry = jest.fn();

jest.mock("jotai", () => ({ ...jest.requireActual("jotai"), useAtomValue: () => "dark" }));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "account" }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePageWithPoolPath: jest.fn() }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ width: 1200 }) }));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => ({ data: {} }) }));
jest.mock("@hooks/pool/data/use-incentivize-pool", () => ({
  useIncentivizePool: ({ page }: { page: number }) => ({
    data: [],
    totalCount: page === 1 ? 16 : mockPageState === "shrink" ? 8 : mockPageState === "success" ? 16 : 0,
    isFetched: true,
    isSuccess: page === 1 || mockPageState === "success" || mockPageState === "shrink",
    isLoading: page === 2 && mockPageState === "loading",
    isError: page === 2 && mockPageState === "error",
    refetch: mockRetry,
  }),
}));
jest.mock("../../components/incentivized-pool-card-list/IncentivizedPoolCardList", () => ({
  __esModule: true,
  default: ({ page, onPageChange, isError, isLoading, onRetry }: {
    page: number;
    onPageChange: (page: number) => void;
    isError: boolean;
    isLoading: boolean;
    onRetry: () => void;
  }) => (
    <div>
      <div data-testid="page">{page}</div>
      <button onClick={() => onPageChange(2)}>page two</button>
      {isError && <button onClick={onRetry}>retry</button>}
      {isLoading && <span>loading</span>}
    </div>
  ),
}));

describe("IncentivizedPoolCardListContainer", () => {
  beforeEach(() => {
    mockPageState = "error";
    mockRetry.mockReset();
  });

  it("does not clamp a failed page while retrying, but clamps after a successful shrink", () => {
    const { rerender } = render(<IncentivizedPoolCardListContainer />);
    fireEvent.click(screen.getByText("page two"));
    expect(screen.getByTestId("page")).toHaveTextContent("2");
    fireEvent.click(screen.getByText("retry"));
    expect(mockRetry).toHaveBeenCalledTimes(1);

    mockPageState = "loading";
    rerender(<IncentivizedPoolCardListContainer />);
    expect(screen.getByText("loading")).toBeInTheDocument();
    expect(screen.getByTestId("page")).toHaveTextContent("2");

    mockPageState = "success";
    rerender(<IncentivizedPoolCardListContainer />);
    expect(screen.getByTestId("page")).toHaveTextContent("2");

    mockPageState = "shrink";
    rerender(<IncentivizedPoolCardListContainer />);
    expect(screen.getByTestId("page")).toHaveTextContent("1");
  });
});
