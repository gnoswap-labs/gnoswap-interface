import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import { IncentivizePoolCardInfo } from "@models/pool/info/pool-card-info";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import AvailableStakingPoolsContainer from "./AvailableStakingPoolsContainer";

const token = (symbol: string): TokenModel => ({
  type: "GRC20",
  chainId: "",
  createdAt: "",
  name: symbol,
  path: symbol,
  decimals: 6,
  symbol,
  displaySymbol: symbol,
  logoURI: "",
  priceID: symbol,
});

const mockPools: IncentivizePoolCardInfo[] = Array.from({ length: 11 }, (_, index) => ({
  poolId: `pool-${index + 1}`,
  poolPath: `pool-${index + 1}`,
  incentivized: true,
  hasStakedPosition: false,
  tokenA: token(`TOKEN${index + 1}`),
  tokenB: token("GNS"),
  feeTier: "FEE_3000",
  liquidity: "1",
  apr: "1",
  stakingApr: `${index + 1}`,
  volume24h: "1",
  fees24h: "1",
  rewardTokens: [],
  price: 1,
  currentTick: 0,
  tvl: `${11 - index}`,
}));

let mockVisibleCount = 11;
let mockPageError = false;
const mockRetry = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/common/use-prefetch-navigation", () => ({ usePrefetchNavigation: () => ({ prefetch: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (value: unknown) => value }) }));
jest.mock("@hooks/pool/data/use-incentivize-pool", () => ({
  useIncentivizePool: ({ page, limit, sortBy, sortDir }: { page: number; limit: number; sortBy: string; sortDir: string }) => {
    if (mockPageError) {
      return { data: [], totalCount: 0, isLoading: false, isFetched: true, isError: true, refetch: mockRetry };
    }
    const sorted = mockPools.slice(0, mockVisibleCount).sort((a, b) => {
      if (sortBy === "pairName") {
        const left = `${a.tokenA.symbol}/${a.tokenB.symbol}/${a.feeTier}`;
        const right = `${b.tokenA.symbol}/${b.tokenB.symbol}/${b.feeTier}`;
        return left.localeCompare(right) * (sortDir === "asc" ? 1 : -1);
      }
      const key = sortBy === "stakingApr" ? "stakingApr" : "tvl";
      return (Number(a[key]) - Number(b[key])) * (sortDir === "asc" ? 1 : -1);
    });
    return {
      data: sorted.slice((page - 1) * limit, page * limit),
      totalCount: sorted.length,
      isLoading: false,
      isFetched: true,
      isError: false,
      refetch: mockRetry,
    };
  },
}));

describe("AvailableStakingPoolsContainer", () => {
  beforeEach(() => {
    mockVisibleCount = mockPools.length;
    mockPageError = false;
    mockRetry.mockClear();
  });

  it("reaches later pools and sorts the whole result when changing columns", () => {
    render(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);

    expect(screen.queryByText("TOKEN11/GNS")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("TOKEN11/GNS")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "StakePosition:availablePools.column.stakingApr" }));
    expect(screen.getByRole("button", { name: "1" })).toHaveClass("selected");
    expect(screen.getByText("TOKEN11/GNS")).toBeInTheDocument();
    expect(screen.queryByText("TOKEN1/GNS")).not.toBeInTheDocument();
  });

  it("sorts pool names across the full result before paging", () => {
    render(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "StakePosition:availablePools.column.poolName" }));
    expect(screen.getByText("TOKEN9/GNS")).toBeInTheDocument();
    expect(screen.queryByText("TOKEN1/GNS")).not.toBeInTheDocument();
  });

  it("returns to the last available page when the pool count shrinks", () => {
    const { rerender } = render(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("TOKEN11/GNS")).toBeInTheDocument();

    mockVisibleCount = 1;
    rerender(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    expect(screen.getByText("TOKEN1/GNS")).toBeInTheDocument();
  });

  it("keeps the current page and offers retry when loading fails", () => {
    const { rerender } = render(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    mockPageError = true;
    rerender(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(mockRetry).toHaveBeenCalledTimes(1);

    mockPageError = false;
    rerender(<GnoswapThemeProvider><AvailableStakingPoolsContainer /></GnoswapThemeProvider>);
    expect(screen.getByText("TOKEN11/GNS")).toBeInTheDocument();
  });
});