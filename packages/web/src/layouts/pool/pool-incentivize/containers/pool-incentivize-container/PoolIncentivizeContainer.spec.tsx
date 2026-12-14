import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import React from "react";

import { PoolModel, initialPool } from "@models/pool/pool-model";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import PoolIncentivizeContainer from "./PoolIncentivizeContainer";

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

const mockPools: PoolModel[] = Array.from({ length: 11 }, (_, index) => ({
  ...initialPool,
  id: `pool-${index + 1}`,
  poolPath: `pool-${index + 1}`,
  tokenA: token(`TOKEN${index + 1}`),
  tokenB: token("GNS"),
  fee: "3000",
  tvl: "10",
}));
let mockPageError = false;
let mockSecondPageLoading = false;
let mockSecondPageError = false;
const mockRetry = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (value: unknown) => value }) }));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({ useTokenAmountInput: () => ({ amount: "0", balance: "0" }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateTokenPrices: jest.fn(), walletBalances: {} }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ connected: false, isSwitchNetwork: false }) }));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({ useConnectWalletModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@hooks/pool/ui/use-incentivize-pool-modal", () => ({ useIncentivizePoolModal: () => ({ openModal: jest.fn() }) }));
jest.mock("@query/pools", () => ({ useGetIncentiveCreationDeposit: () => ({ data: "0" }) }));
jest.mock("@query/pools/use-get-pool-page", () => ({
  useGetPoolPage: (
    params: { page: number; limit: number; search?: string },
    options: { enabled: boolean },
  ) => {
    if (!options.enabled) return { data: undefined, isLoading: true };
    if (params.page === 2 && mockSecondPageLoading) return { data: undefined, isLoading: true, refetch: mockRetry };
    if (params.page === 2 && mockSecondPageError) return { data: undefined, isLoading: false, isError: true, refetch: mockRetry };
    if (mockPageError) return { data: undefined, isLoading: false, isError: true, refetch: mockRetry };
    const matching = mockPools.filter(pool => pool.tokenA.symbol.toLowerCase().includes((params.search ?? "").toLowerCase()));
    return {
      data: { items: matching.slice((params.page - 1) * params.limit, params.page * params.limit), totalCount: matching.length },
      isLoading: false,
      isError: false,
      refetch: mockRetry,
    };
  },
}));
jest.mock("../../components/pool-incentivize/PoolIncentivize", () => {
  const Selector = require("../../components/pool-incentivize/pool-incentivize-select-pool/PoolIncentivizeSelectPool").default;
  const { PoolMapper } = require("@models/pool/mapper/pool-mapper");
  return {
    __esModule: true,
    default: ({ pools, selectedPool, selectPool, poolPagination }: {
      pools: PoolModel[];
      selectedPool: PoolModel | null;
      selectPool: (id: string) => void;
      poolPagination: object;
    }) => (
      <Selector
        pools={pools.map(PoolMapper.toPoolSelectItemInfo)}
        selectedPool={selectedPool ? PoolMapper.toPoolSelectItemInfo(selectedPool) : null}
        select={selectPool}
        pagination={poolPagination}
      />
    ),
  };
});

describe("PoolIncentivizeContainer", () => {
  beforeEach(() => {
    mockPageError = false;
    mockSecondPageLoading = false;
    mockSecondPageError = false;
    mockRetry.mockClear();
  });

  it("searches the complete server result and can select a pool outside the first page", () => {
    jest.useFakeTimers();
    try {
      render(<JotaiProvider><GnoswapThemeProvider><PoolIncentivizeContainer /></GnoswapThemeProvider></JotaiProvider>);
      fireEvent.click(screen.getByText("common:select"));
      expect(screen.queryByText("TOKEN11/GNS")).not.toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText("IncentivizePool:incentiPool.form.pool.searchPlaceHolder"), {
        target: { value: "TOKEN11" },
      });
      act(() => jest.advanceTimersByTime(250));
      fireEvent.click(screen.getByText("TOKEN11/GNS"));
      expect(screen.queryByText("common:select")).not.toBeInTheDocument();
      expect(screen.getAllByText("TOKEN11/GNS").length).toBeGreaterThan(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps pagination usable while page two loads or fails, and resets it for a new search", () => {
    jest.useFakeTimers();
    try {
      mockSecondPageLoading = true;
      const view = render(<JotaiProvider><GnoswapThemeProvider><PoolIncentivizeContainer /></GnoswapThemeProvider></JotaiProvider>);
      fireEvent.click(screen.getByText("common:select"));
      fireEvent.click(screen.getByRole("button", { name: "2" }));
      expect(screen.queryByText("TOKEN1/GNS")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();

      mockSecondPageLoading = false;
      mockSecondPageError = true;
      view.rerender(<JotaiProvider><GnoswapThemeProvider><PoolIncentivizeContainer /></GnoswapThemeProvider></JotaiProvider>);
      expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
      expect(screen.queryByText("TOKEN1/GNS")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
      expect(mockRetry).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "1" }));
      expect(screen.getByText("TOKEN1/GNS")).toBeInTheDocument();

      fireEvent.change(screen.getByPlaceholderText("IncentivizePool:incentiPool.form.pool.searchPlaceHolder"), {
        target: { value: "TOKEN11" },
      });
      expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
      expect(screen.queryByText("TOKEN1/GNS")).not.toBeInTheDocument();
      act(() => jest.advanceTimersByTime(250));
      expect(screen.getByText("TOKEN11/GNS")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("offers a retry rather than treating a failed pool search as empty", () => {
    mockPageError = true;
    render(<JotaiProvider><GnoswapThemeProvider><PoolIncentivizeContainer /></GnoswapThemeProvider></JotaiProvider>);
    fireEvent.click(screen.getByText("common:select"));
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });
});
