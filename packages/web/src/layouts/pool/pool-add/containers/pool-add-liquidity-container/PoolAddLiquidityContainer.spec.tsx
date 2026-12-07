import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import React from "react";

import { initialDetailPool } from "@models/pool/pool-detail-model";
import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { QUERY_KEY } from "@query/query-keys";
import { encryptId } from "@utils/common";
import EarnAddLiquidityContainer from "../earn-add-liquidity-container/EarnAddLiquidityContainer";
import PoolAddLiquidityContainer from "./PoolAddLiquidityContainer";

const mockTokenA: TokenModel = {
  path: "gno.land/r/test/aaa",
  type: "GRC20",
  chainId: "test",
  name: "Token A",
  symbol: "AAA",
  displaySymbol: "AAA",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: "aaa",
};
const mockTokenB: TokenModel = { ...mockTokenA, path: "gno.land/r/test/bbb", symbol: "BBB", displaySymbol: "BBB" };
const mockPoolPath = `${mockTokenA.path}:${mockTokenB.path}:3000`;
const mockPool = { ...initialDetailPool, tokenA: mockTokenA, tokenB: mockTokenB, price: 1, currentTick: 0 };
const mockPools = [{ fee: 3000, price: 1, liquidity: "1000", tvl: "1000" }];
const mockPoolRepository = {
  getPoolDetailByPoolPath: jest.fn(),
  getPoolLiquidity: jest.fn(),
  getPoolSqrtPriceX96: jest.fn(),
};
const mockTokenData = {
  tokens: [mockTokenA, mockTokenB],
  displayBalanceMap: { [mockTokenA.path]: 10000, [mockTokenB.path]: 10000 },
  displayBalanceStringMap: { [mockTokenA.path]: "10000", [mockTokenB.path]: "10000" },
  tokenPrices: {},
  loading: false,
  updateTokens: jest.fn(),
  updateTokenPrices: jest.fn(),
  updateBalances: jest.fn(),
  refetchGrc20Balances: jest.fn(),
};
const mockRouter = {
  query: { tokenA: mockTokenA.path, tokenB: mockTokenB.path, fee_tier: "3000" },
  isReady: false,
  getPoolPath: () => mockPoolPath,
  getReferrerParameter: () => null,
};
let mockPathname = "/earn/add";

jest.mock("next/router", () => ({ useRouter: () => ({ pathname: mockPathname }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => mockRouter }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: mockPoolRepository, currentChainId: "test" }),
}));
jest.mock("@hooks/common/use-router-back", () => ({ useRouterBack: () => undefined }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ getCurrentReferralAddress: () => null }) }));
jest.mock("@hooks/common/use-slippage", () => ({ useSlippage: () => ({ slippage: 0.5, changeSlippage: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => mockTokenData }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: null, isSwitchNetwork: false, currentChainId: "test" }),
}));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({
  useConnectWalletModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/pool/data/use-pool-data", () => ({ usePoolData: () => ({ updatePools: jest.fn() }) }));
jest.mock("@hooks/pool/data/use-pool", () => ({
  usePool: () => ({
    pools: mockPools,
    feetierOfLiquidityMap: {},
    createPool: jest.fn(),
    addLiquidity: jest.fn(),
    isFetchedPools: true,
    isFetchingPools: false,
    fetching: false,
  }),
}));
jest.mock("@hooks/pool/data/use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));
jest.mock("@hooks/pool/ui/use-pool-add-liquidity-confirm-modal", () => ({
  usePoolAddLiquidityConfirmModal: () => ({ openAddPositionModal: jest.fn() }),
}));
jest.mock("@utils/page.utils", () => ({
  makeRouteUrl: () => "",
  replaceRouteUrlWithoutNavigation: jest.fn(),
}));
jest.mock("@components/common/token-amount-input/TokenAmountInput", () => ({
  __esModule: true,
  default: ({ token, amount, changeAmount }: {
    token: TokenModel | null;
    amount: string;
    changeAmount: (amount: string) => void;
  }) => (
    <input aria-label={`${token?.symbol} amount`} value={amount} onChange={event => changeAmount(event.target.value)} />
  ),
}));
jest.mock("@layouts/pool/common/components/select-price-range/SelectPriceRange", () => ({
  __esModule: true,
  default: function MockSelectPriceRange({ tokenA, tokenB, selectPool }: {
    tokenA: TokenModel | null;
    tokenB: TokenModel | null;
    selectPool: {
      setCompareToken: (token: TokenModel) => void;
      setMinPosition: (price: number) => void;
      setMaxPosition: (price: number) => void;
    };
  }) {
    const { useEffect } = jest.requireActual("react") as typeof React;
    useEffect(() => {
      if (tokenA && tokenB) {
        selectPool.setCompareToken(tokenA);
        selectPool.setMinPosition(0.5);
        selectPool.setMaxPosition(2);
      }
    }, [tokenA?.path, tokenB?.path]);
    return null;
  },
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-fee-tier/SelectFeeTier", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-pair/SelectPair", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-price-range-summary/SelectPriceRangeSummary", () => ({
  __esModule: true,
  default: () => null,
}));

const Q96 = 2n ** 96n;
const poolKey = [QUERY_KEY.poolFromDb, encryptId(mockPoolPath)];
const liquidityKey = [QUERY_KEY.poolLiquidity, mockPoolPath, "test"];
const sqrtPriceKey = [QUERY_KEY.poolSqrtPriceX96, mockPoolPath, "test"];
const failures = [
  ["pool API", "getPoolDetailByPoolPath", poolKey, mockPool],
  ["liquidity RPC", "getPoolLiquidity", liquidityKey, "1000"],
  ["price RPC", "getPoolSqrtPriceX96", sqrtPriceKey, Q96],
] as const;
const routes = [
  ["earn add", "/earn/add", EarnAddLiquidityContainer],
  ["pool add", "/earn/pool/add", PoolAddLiquidityContainer],
] as const;
const directions = [
  ["AAA", "BBB"],
  ["BBB", "AAA"],
] as const;

function amount(symbol: string) {
  return (screen.getByLabelText(`${symbol} amount`) as HTMLInputElement).value;
}

function typeAmount(symbol: string, value: string) {
  fireEvent.change(screen.getByLabelText(`${symbol} amount`), { target: { value } });
}

function supplyButton() {
  return screen.getByRole("button", { name: /AddPosition:(card\.title|btn\.enterAmt)/ });
}

describe.each(routes)("%s pool quote", (_name, pathname, Container) => {
  let client: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = pathname;
    mockPoolRepository.getPoolDetailByPoolPath.mockResolvedValue(mockPool);
    mockPoolRepository.getPoolLiquidity.mockResolvedValue("1000");
    mockPoolRepository.getPoolSqrtPriceX96.mockResolvedValue(Q96);
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      logger: { log: console.log, warn: console.warn, error: jest.fn() },
    });
    client.setQueryData(poolKey, mockPool);
    client.setQueryData(liquidityKey, 1000n);
    client.setQueryData(sqrtPriceKey, Q96);
  });

  afterEach(() => client.clear());

  async function mountQuote(manual: string, calculated: string) {
    render(
      <QueryClientProvider client={client}>
        <Provider>
          <GnoswapThemeProvider>
            <Container />
          </GnoswapThemeProvider>
        </Provider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText(`${manual} amount`)).toBeInTheDocument());
    typeAmount(manual, "100");
    await waitFor(() => expect(Number(amount(calculated))).toBeGreaterThan(0));
    await waitFor(() => expect(supplyButton()).toBeEnabled());
  }

  describe.each(directions)("manual %s, calculated %s", (manual, calculated) => {
    it.each(failures)("clears the calculated amount when the %s fails and restores it on recovery", async (_label, method, key, value) => {
      await mountQuote(manual, calculated);
      mockPoolRepository[method].mockRejectedValue(new Error("pool read failed"));
      await act(async () => {
        await client.refetchQueries({ queryKey: key, exact: true });
      });
      await waitFor(() => expect(supplyButton()).toBeDisabled());
      await waitFor(() => expect(Number(amount(calculated))).toBe(0));
      expect(amount(manual)).toBe("100");

      typeAmount(manual, "200");
      expect(amount(manual)).toBe("200");
      expect(Number(amount(calculated))).toBe(0);

      mockPoolRepository[method].mockResolvedValue(value);
      await act(async () => {
        await client.refetchQueries({ queryKey: key, exact: true });
      });
      await waitFor(() => expect(supplyButton()).toBeEnabled());
      expect(amount(manual)).toBe("200");
      expect(Number(amount(calculated))).toBeGreaterThan(0);
    });

    it("preserves both fields and the enabled button during an unchanged background poll", async () => {
      await mountQuote(manual, calculated);
      const quotedAmount = amount(calculated);
      const pending = Promise.withResolvers<bigint>();
      mockPoolRepository.getPoolSqrtPriceX96.mockReturnValueOnce(pending.promise);
      let request!: Promise<void>;
      act(() => {
        request = client.refetchQueries({ queryKey: sqrtPriceKey, exact: true });
      });
      await waitFor(() => expect(client.getQueryState(sqrtPriceKey)?.fetchStatus).toBe("fetching"));
      expect(amount(manual)).toBe("100");
      expect(amount(calculated)).toBe(quotedAmount);
      expect(supplyButton()).toBeEnabled();
      await act(async () => {
        pending.resolve(Q96);
        await request;
      });
      expect(amount(calculated)).toBe(quotedAmount);
      expect(supplyButton()).toBeEnabled();
    });

    it("recalculates when the on-chain square-root price changes but the API price does not", async () => {
      await mountQuote(manual, calculated);
      const quotedAmount = amount(calculated);
      act(() => client.setQueryData(sqrtPriceKey, (Q96 * 11n) / 10n));
      await waitFor(() => expect(amount(calculated)).not.toBe(quotedAmount));
      expect(amount(manual)).toBe("100");
      expect(supplyButton()).toBeEnabled();
    });
  });
});
