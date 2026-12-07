import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import React from "react";

import { TokenModel } from "@models/token/token-model";

import SwapLiquidityContainer from "./SwapLiquidityContainer";

const token = (path: string): TokenModel => ({
  type: "GRC20",
  chainId: "",
  createdAt: "",
  name: path,
  path,
  decimals: 6,
  symbol: path,
  displaySymbol: path,
  logoURI: "",
  priceID: path,
});

const mockSwap = { tokenA: token("gno.land/r/demo/z"), tokenB: token("gno.land/r/demo/a") };
const mockGetPool = jest.fn(async (path: string) => {
  if (!path.endsWith(":3000")) {
    throw Object.assign(new Error("Pool does not exist"), { isAxiosError: true, response: { status: 404 } });
  }
  return { id: path, fee: "3000", tvl: "10", volume24h: 20, apr: "5" };
});
const mockGetPoolPage = jest.fn(async () => ({
  items: [{ id: "gno.land/r/demo/a:gno.land/r/demo/z:3000", fee: "3000", tvl: "10", volume24h: 20, apr: "5" }],
  totalCount: 1,
}));

jest.mock("jotai", () => ({ useAtom: () => [mockSwap] }));
jest.mock("@states/index", () => ({ SwapState: { swap: {} } }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolDetailByPoolPath: mockGetPool, getPoolPage: mockGetPoolPage } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ movePage: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ wugnotPath: "gno.land/r/demo/wugnot", gnot: {}, getGnotPath: (value: TokenModel) => value }),
}));
jest.mock("../../components/swap-liquidity/SwapLiquidity", () => ({
  __esModule: true,
  dummyLiquidityList: ["0.01", "0.05", "0.3", "1"].map(feeTier => ({ feeTier, active: false })),
  default: ({ liquiditys }: { liquiditys: { active: boolean; id: string }[] }) => (
    <div data-testid="liquidity">{liquiditys.filter(item => item.active).map(item => item.id)}</div>
  ),
}));

describe("SwapLiquidityContainer", () => {
  beforeEach(() => {
    mockGetPool.mockClear();
    mockGetPoolPage.mockClear();
  });

  it("uses one pair-filtered page when its count proves the result is complete", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    });
    render(<QueryClientProvider client={client}><SwapLiquidityContainer /></QueryClientProvider>);

    const poolPath = "gno.land/r/demo/a:gno.land/r/demo/z:3000";
    expect(await screen.findByText(poolPath)).toBeInTheDocument();
    expect(mockGetPoolPage).toHaveBeenCalledWith({
      page: 1,
      limit: 4,
      tokenPath: "gno.land/r/demo/a",
      tokenPathB: "gno.land/r/demo/z",
    });
    expect(mockGetPool).not.toHaveBeenCalled();
  });

  it("resolves known fee tiers by path when the pair overflows one page", async () => {
    mockGetPoolPage.mockResolvedValueOnce({
      items: ["2000", "4000", "6000", "8000"].map(fee => ({
        id: `gno.land/r/demo/a:gno.land/r/demo/z:${fee}`,
        fee,
        tvl: "10",
        volume24h: 20,
        apr: "5",
      })),
      totalCount: 5,
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    });
    render(<QueryClientProvider client={client}><SwapLiquidityContainer /></QueryClientProvider>);

    const poolPath = "gno.land/r/demo/a:gno.land/r/demo/z:3000";
    expect(await screen.findByText(poolPath)).toBeInTheDocument();
    expect(mockGetPool).toHaveBeenCalledTimes(4);
    expect(mockGetPool).toHaveBeenCalledWith(poolPath);
  });

  it("does not show nonexistent liquidity when a pool lookup fails", async () => {
    mockGetPoolPage.mockRejectedValueOnce(new Error("network unavailable"));
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    });
    render(<QueryClientProvider client={client}><SwapLiquidityContainer /></QueryClientProvider>);

    await waitFor(() => expect(mockGetPoolPage).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("liquidity")).not.toBeInTheDocument();
  });
});
