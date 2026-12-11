import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { SwapState } from "@states/index";
import EarnAddLiquidityContainer from "../earn-add-liquidity-container/EarnAddLiquidityContainer";
import PoolAddLiquidityContainer from "./PoolAddLiquidityContainer";

const baseToken: TokenModel = {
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
const tokenAAA = baseToken;
const tokenBBB: TokenModel = { ...baseToken, path: "gno.land/r/test/bbb", symbol: "BBB", displaySymbol: "BBB" };
const tokenTradable: TokenModel = {
  ...baseToken,
  path: "gno.land/r/test/ccc",
  symbol: "CCC",
  displaySymbol: "CCC",
  tradable: true,
};
const tokenNonTradable: TokenModel = {
  ...baseToken,
  path: "gno.land/r/test/ntd",
  symbol: "NTD",
  displaySymbol: "NTD",
  tradable: false,
};
const xgnsRealm: TokenModel = {
  ...baseToken,
  path: "gno.land/r/gnoswap/gov/xgns",
  symbol: "xGNS",
  displaySymbol: "xGNS",
  tradable: false,
};
const xgnsCanonical: TokenModel = { ...xgnsRealm, path: "gno.land/r/gnoswap/gov/xgns.xGNS" };
// A token that merely carries the same symbol is an unrelated token.
const xgnsLookalike: TokenModel = { ...baseToken, path: "gno.land/r/other/xgns", symbol: "xGNS", displaySymbol: "xGNS" };

const allTokens = [
  tokenAAA,
  tokenBBB,
  tokenTradable,
  tokenNonTradable,
  xgnsRealm,
  xgnsCanonical,
  xgnsLookalike,
];

const mockTokenData = {
  tokens: allTokens,
  displayBalanceMap: {},
  displayBalanceStringMap: {},
  tokenPrices: {},
  loading: false,
  updateTokens: jest.fn(),
  updateTokenPrices: jest.fn(),
  updateBalances: jest.fn(),
  refetchGrc20Balances: jest.fn(),
};
const mockRouter: {
  query: Record<string, string>;
  isReady: boolean;
  getPoolPath: () => string;
  getReferrerParameter: () => null;
} = {
  query: {},
  isReady: false,
  getPoolPath: () => "",
  getReferrerParameter: () => null,
};
let mockPathname = "/earn/add";
const mockConfirmModalArgs = jest.fn();
const mockPoolRepository = {
  getPoolDetailByPoolPath: jest.fn().mockResolvedValue(null),
  getPoolLiquidity: jest.fn(),
  getPoolSqrtPriceX96: jest.fn(),
};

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
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: null, isSwitchNetwork: false, currentChainId: "test" }),
}));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({
  useConnectWalletModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/pool/data/use-pool-data", () => ({ usePoolData: () => ({ updatePools: jest.fn() }) }));
jest.mock("@hooks/pool/data/use-pool", () => {
  const pool = {
    pools: [],
    feetierOfLiquidityMap: {},
    createPool: jest.fn(),
    addLiquidity: jest.fn(),
    isFetchedPools: true,
    isFetchingPools: false,
    fetching: false,
  };
  return { usePool: () => pool };
});
jest.mock("@hooks/pool/data/use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: false }),
}));
jest.mock("@hooks/pool/ui/use-pool-add-liquidity-confirm-modal", () => ({
  usePoolAddLiquidityConfirmModal: (args: unknown) => {
    mockConfirmModalArgs(args);
    return { openAddPositionModal: jest.fn() };
  },
}));
jest.mock("@utils/page.utils", () => ({
  makeRouteUrl: () => "",
  replaceRouteUrlWithoutNavigation: jest.fn(),
}));
jest.mock("@components/common/token-amount-input/TokenAmountInput", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/common/components/select-price-range/SelectPriceRange", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-fee-tier/SelectFeeTier", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-price-range-summary/SelectPriceRangeSummary", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@layouts/pool/pool-add/components/pool-add-liquidity/select-pair/SelectPair", () => ({
  __esModule: true,
  default: ({
    tokenA,
    tokenB,
    changeTokenA,
    changeTokenB,
  }: {
    tokenA: TokenModel | null;
    tokenB: TokenModel | null;
    changeTokenA: (token: TokenModel) => void;
    changeTokenB: (token: TokenModel) => void;
  }) => {
    const tokens: TokenModel[] = jest.requireMock("@hooks/token/data/use-token-data").useTokenData().tokens;
    return (
      <div>
        <span data-testid="token-a">{tokenA?.path ?? "none"}</span>
        <span data-testid="token-b">{tokenB?.path ?? "none"}</span>
        {tokens.map(token => (
          <React.Fragment key={token.path}>
            <button onClick={() => changeTokenA(token)}>{`pick A ${token.path}`}</button>
            <button onClick={() => changeTokenB(token)}>{`pick B ${token.path}`}</button>
          </React.Fragment>
        ))}
      </div>
    );
  },
}));

const routes = [
  ["earn add", "/earn/add", EarnAddLiquidityContainer],
  ["pool add", "/earn/pool/add", PoolAddLiquidityContainer],
] as const;

describe.each(routes)("%s token restrictions", (_name, pathname, Container) => {
  let client: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = pathname;
    mockRouter.query = {};
    mockRouter.getPoolPath = () => "";
    client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  });

  afterEach(() => client.clear());

  const mount = (store = createStore()) => {
    const query = mockRouter.query;
    // The pool route reads the pair from the pool path, the earn route from the query.
    mockRouter.getPoolPath = () => `${query.tokenA ?? ""}:${query.tokenB ?? ""}:3000`;
    render(
      <QueryClientProvider client={client}>
        <Provider store={store}>
          <GnoswapThemeProvider>
            <Container />
          </GnoswapThemeProvider>
        </Provider>
      </QueryClientProvider>,
    );
    return store;
  };

  const tokenA = () => screen.getByTestId("token-a").textContent;
  const tokenB = () => screen.getByTestId("token-b").textContent;
  const pick = (side: "A" | "B", token: TokenModel) => fireEvent.click(screen.getByText(`pick ${side} ${token.path}`));
  const lastConfirmPair = () => {
    const args = mockConfirmModalArgs.mock.calls.at(-1)?.[0] as { tokenA: TokenModel | null; tokenB: TokenModel | null };
    return [args.tokenA?.path ?? null, args.tokenB?.path ?? null];
  };

  it.each([
    ["the configured realm path", xgnsRealm],
    ["the canonical token path", xgnsCanonical],
    ["a non-tradable token path", tokenNonTradable],
  ])("does not carry %s from a link into confirmation", async (_label, token) => {
    mockRouter.query = { tokenA: token.path, tokenB: tokenBBB.path, fee_tier: "3000" };
    const store = mount();

    await waitFor(() => expect(store.get(SwapState.swap).tokenB?.path).toBe(tokenBBB.path));
    expect(store.get(SwapState.swap).tokenA).toBeNull();
    expect(lastConfirmPair()).toEqual([null, tokenBBB.path]);
  });

  if (pathname === "/earn/add") {
    it("ignores restricted picker choices but still accepts an unrelated xGNS lookalike", () => {
      mount();

      pick("A", xgnsCanonical);
      pick("B", xgnsRealm);
      pick("A", tokenNonTradable);
      pick("B", tokenNonTradable);
      expect(tokenA()).toBe("none");
      expect(tokenB()).toBe("none");

      pick("B", xgnsLookalike);
      expect(tokenB()).toBe(xgnsLookalike.path);
    });
  }

  it("drops xGNS carried over in the shared token state, so it never reaches the confirmation", async () => {
    const store = createStore();
    store.set(SwapState.swap, { tokenA: xgnsCanonical, tokenB: tokenBBB, type: "EXACT_IN" });
    mount(store);

    await waitFor(() => expect(store.get(SwapState.swap).tokenA).toBeNull());
    for (const [first, second] of mockConfirmModalArgs.mock.calls.map(([args]) => [args.tokenA?.path, args.tokenB?.path])) {
      expect([first, second]).not.toContain(xgnsCanonical.path);
    }
  });
});
