import { act, fireEvent, render, screen } from "@testing-library/react";

import type { PoolModel } from "@models/pool/pool-model";
import type { TokenModel } from "@models/token/token-model";

import EarnAddLiquidityContainer from "./EarnAddLiquidityContainer";

const Q96 = 2n ** 96n;

const makeToken = (path: string, symbol: string): TokenModel =>
  ({
    chainId: "dev.gnoswap",
    createdAt: "0001-01-01T00:00:00Z",
    path,
    name: symbol,
    symbol,
    displaySymbol: symbol,
    type: "GRC20",
    decimals: 6,
    logoURI: "",
    priceID: path,
  }) as TokenModel;

const tokenA = makeToken("gno.land/r/test/aaa", "AAA");
const tokenB = makeToken("gno.land/r/test/bbb", "BBB");
const tokenC = makeToken("gno.land/r/test/ccc", "CCC");
let existingPools = [{ fee: 3000, price: 1, liquidity: "1" }] as unknown as PoolModel[];
let mockIsFetchedPools = true;

const mockRouter = {
  query: { tokenA: tokenA.path, tokenB: tokenB.path, fee_tier: "3000" },
  isReady: false,
  getReferrerParameter: () => null,
};

const mockTokenData = {
  refetchGrc20Balances: jest.fn(),
  updateBalances: jest.fn(),
  updateTokenPrices: jest.fn(),
  tokens: [tokenA, tokenB, tokenC],
  loading: false,
  displayBalanceMap: {},
  displayBalanceStringMap: {},
  tokenPrices: {},
};

const mockSelectPoolFunctions = {
  setIsChangeMinMax: jest.fn(),
  setFullRange: jest.fn(),
  setCompareToken: jest.fn(),
  resetRange: jest.fn(),
};

interface PoolState {
  currentPrice: number | null;
  sqrtPriceX96?: bigint;
}

const makeSelectPool = (state: PoolState) => ({
  ...mockSelectPoolFunctions,
  ...state,
  orientedSqrtPriceX96: state.sqrtPriceX96,
  isCreate: false,
  isOrderedPrice: true,
  isChangeMinMax: false,
  selectedFullRange: false,
  compareToken: tokenA,
  tickSpacing: 60,
  feeApr: null,
  estimatedAPR: null,
  feeBoost: null,
  depositRatio: state.currentPrice === null ? null : 50,
  minPrice: 0.5,
  maxPrice: 2,
  minPosition: 0.5,
  maxPosition: 2,
});

let mockSelectPool = makeSelectPool({ currentPrice: 1, sqrtPriceX96: Q96 });

jest.mock("@states/index", () => {
  const { atom } = jest.requireActual("jotai");
  return { SwapState: { swap: atom({}) } };
});
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => mockRouter }));
jest.mock("@hooks/common/use-router-back", () => ({ useRouterBack: () => undefined }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/common/use-referral", () => ({ useReferral: () => ({ getCurrentReferralAddress: () => null }) }));
jest.mock("@hooks/common/use-slippage", () => ({ useSlippage: () => ({ slippage: 0.5, changeSlippage: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => mockTokenData }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: false, account: null, switchNetwork: jest.fn(), isSwitchNetwork: false }),
}));
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({
  useConnectWalletModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/pool/data/use-select-pool", () => ({ useSelectPool: () => mockSelectPool }));
jest.mock("@hooks/pool/data/use-pool", () => ({
  usePool: () => ({
    fetching: false,
    pools: existingPools,
    feetierOfLiquidityMap: {},
    createPool: jest.fn(),
    addLiquidity: jest.fn(),
    isFetchedPools: mockIsFetchedPools,
    isFetchingPools: false,
  }),
}));
jest.mock("@hooks/pool/ui/use-pool-add-liquidity-confirm-modal", () => ({
  usePoolAddLiquidityConfirmModal: () => ({ openAddPositionModal: jest.fn() }),
}));
jest.mock("../../components/pool-add-liquidity/PoolAddLiquidity", () => ({
  __esModule: true,
  default: ({
    tokenAInput,
    defaultPrice,
    tokenBInput,
    changeTokenAAmount,
    changeTokenBAmount,
    feeTier,
    selectFeeTier,
    createOption,
    changeStartingPrice,
    changeTokenB,
  }: {
    tokenAInput: { amount: string };
    defaultPrice: number | null;
    tokenBInput: { amount: string };
    changeTokenAAmount: (amount: string) => void;
    changeTokenBAmount: (amount: string) => void;
    feeTier: string | null;
    selectFeeTier: (tier: string) => void;
    createOption: { isCreate: boolean; startPrice: number | null };
    changeStartingPrice: (price: string) => void;
    changeTokenB: (token: TokenModel) => void;
  }) => (
    <div data-testid="liquidity-form" data-default-price={defaultPrice ?? ""}>
      <input aria-label="token-a-amount" value={tokenAInput.amount} onChange={e => changeTokenAAmount(e.target.value)} />
      <input aria-label="token-b-amount" value={tokenBInput.amount} onChange={e => changeTokenBAmount(e.target.value)} />
      <div data-testid="fee-selection" data-tier={feeTier ?? ""} data-create={String(createOption.isCreate)}
        data-start-price={createOption.startPrice ?? ""} />
      <button onClick={() => selectFeeTier("FEE_500")}>Select 0.05%</button>
      <button onClick={() => changeStartingPrice("2")}>Set starting price</button>
      <button onClick={() => changeTokenB(tokenC)}>Change pair</button>
      <button onClick={() => changeTokenB(tokenB)}>Restore pair</button>
    </div>
  ),
}));

const amountOf = (side: "a" | "b") => (screen.getByLabelText(`token-${side}-amount`) as HTMLInputElement).value;
const typeAmount = (side: "a" | "b", value: string) =>
  fireEvent.change(screen.getByLabelText(`token-${side}-amount`), { target: { value } });

describe("EarnAddLiquidityContainer paired amounts while pool state is unavailable", () => {
  const available: PoolState = { currentPrice: 1, sqrtPriceX96: Q96 };
  const unavailable: PoolState = { currentPrice: null };
  // Recovery happens at a different price so a recalculated quote cannot be confused with the stale one.
  const recovered: PoolState = {
    currentPrice: 1.5,
    sqrtPriceX96: (BigInt(Math.round(Math.sqrt(1.5) * 1e9)) * Q96) / 1_000_000_000n,
  };

  beforeEach(() => {
    mockSelectPool = makeSelectPool(available);
  });

  it("clears only the derived token B amount, keeps token A input, and recalculates on recovery (exact-in)", () => {
    const { rerender } = render(<EarnAddLiquidityContainer />);
    const setPoolState = (state: PoolState) => {
      mockSelectPool = makeSelectPool(state);
      act(() => rerender(<EarnAddLiquidityContainer />));
    };

    typeAmount("a", "100");
    const availableQuote = amountOf("b");
    expect(amountOf("a")).toBe("100");
    expect(Number(availableQuote)).toBeGreaterThan(0);

    setPoolState(unavailable);
    expect(amountOf("a")).toBe("100");
    expect(amountOf("b")).toBe("0");

    typeAmount("a", "200");
    expect(amountOf("a")).toBe("200");
    expect(amountOf("b")).toBe("0");

    setPoolState(recovered);
    expect(amountOf("a")).toBe("200");
    expect(Number(amountOf("b"))).toBeGreaterThan(0);
    expect(amountOf("b")).not.toBe(availableQuote);

    setPoolState(available);
    typeAmount("a", "100");
    expect(amountOf("b")).toBe(availableQuote);
  });

  it("clears only the derived token A amount, keeps token B input, and recalculates on recovery (exact-out)", () => {
    const { rerender } = render(<EarnAddLiquidityContainer />);
    const setPoolState = (state: PoolState) => {
      mockSelectPool = makeSelectPool(state);
      act(() => rerender(<EarnAddLiquidityContainer />));
    };

    typeAmount("b", "100");
    const availableQuote = amountOf("a");
    expect(amountOf("b")).toBe("100");
    expect(Number(availableQuote)).toBeGreaterThan(0);

    setPoolState(unavailable);
    expect(amountOf("b")).toBe("100");
    expect(amountOf("a")).toBe("0");

    typeAmount("b", "200");
    expect(amountOf("b")).toBe("200");
    expect(amountOf("a")).toBe("0");

    setPoolState(recovered);
    expect(amountOf("b")).toBe("200");
    expect(Number(amountOf("a"))).toBeGreaterThan(0);
    expect(amountOf("a")).not.toBe(availableQuote);

    setPoolState(available);
    typeAmount("b", "100");
    expect(amountOf("a")).toBe(availableQuote);
  });
});

it("uses the most liquid pool price without mutating the shared pair result", () => {
  const previousPools = existingPools;
  existingPools = Object.freeze([
    { fee: 3000, price: 2, liquidity: "1" },
    { fee: 500, price: 4, liquidity: "10" },
  ]) as unknown as PoolModel[];
  try {
    render(<EarnAddLiquidityContainer />);
    expect(screen.getByTestId("liquidity-form")).toHaveAttribute("data-default-price", "4");
    expect(existingPools.map(pool => pool.fee)).toEqual([3000, 500]);
  } finally {
    existingPools = previousPools;
  }
});

describe("fee tier selection while pair pools load", () => {
  beforeEach(() => {
    mockIsFetchedPools = false;
    existingPools = [];
    mockRouter.query.fee_tier = "3000";
  });

  afterEach(() => {
    mockIsFetchedPools = true;
    existingPools = [{ fee: 3000, price: 1, liquidity: "1" }] as unknown as PoolModel[];
    mockRouter.query.fee_tier = "3000";
  });

  it.each([
    [500, "false"],
    [3000, "true"],
  ])("preserves the chosen tier and starting price when fee %i arrives", (fee, isCreate) => {
    const { rerender } = render(<EarnAddLiquidityContainer />);
    fireEvent.click(screen.getByText("Select 0.05%"));
    fireEvent.click(screen.getByText("Set starting price"));
    const selection = screen.getByTestId("fee-selection");
    const startingPrice = selection.getAttribute("data-start-price");
    expect(Number(startingPrice)).toBeGreaterThan(0);

    existingPools = [{ fee, price: 1, liquidity: "1" }] as unknown as PoolModel[];
    mockIsFetchedPools = true;
    rerender(<EarnAddLiquidityContainer />);
    expect(selection).toHaveAttribute("data-tier", "FEE_500");
    expect(selection).toHaveAttribute("data-create", isCreate);
    expect(selection).toHaveAttribute("data-start-price", startingPrice);
  });

  it.each([["500", "FEE_500"], ["", "FEE_3000"]])(
    "initializes URL tier %s or the default when nothing was selected",
    (urlTier, expectedTier) => {
      mockRouter.query.fee_tier = urlTier;
      const { rerender } = render(<EarnAddLiquidityContainer />);
      existingPools = [{ fee: 500, price: 1, liquidity: "1" }] as unknown as PoolModel[];
      mockIsFetchedPools = true;
      rerender(<EarnAddLiquidityContainer />);
      expect(screen.getByTestId("fee-selection")).toHaveAttribute("data-tier", expectedTier);
      expect(screen.getByTestId("fee-selection")).toHaveAttribute("data-create", String(expectedTier !== "FEE_500"));
    },
  );

  it("does not carry a selection or starting price to a different pair", () => {
    const { rerender } = render(<EarnAddLiquidityContainer />);
    fireEvent.click(screen.getByText("Select 0.05%"));
    fireEvent.click(screen.getByText("Set starting price"));
    fireEvent.click(screen.getByText("Change pair"));
    existingPools = [{ fee: 3000, price: 1, liquidity: "1" }] as unknown as PoolModel[];
    mockIsFetchedPools = true;
    rerender(<EarnAddLiquidityContainer />);
    const selection = screen.getByTestId("fee-selection");
    expect(selection).toHaveAttribute("data-tier", "FEE_3000");
    expect(selection).toHaveAttribute("data-create", "false");
    expect(selection).toHaveAttribute("data-start-price", "");
  });

  it("reinitializes a previously loaded pair after changing away and back", () => {
    mockIsFetchedPools = true;
    existingPools = [{ fee: 3000, price: 1, liquidity: "1" }] as unknown as PoolModel[];
    const { rerender } = render(<EarnAddLiquidityContainer />);
    fireEvent.click(screen.getByText("Select 0.05%"));
    mockIsFetchedPools = false;
    fireEvent.click(screen.getByText("Change pair"));
    mockIsFetchedPools = true;
    fireEvent.click(screen.getByText("Restore pair"));
    rerender(<EarnAddLiquidityContainer />);
    expect(screen.getByTestId("fee-selection")).toHaveAttribute("data-tier", "FEE_3000");
    expect(screen.getByTestId("fee-selection")).toHaveAttribute("data-create", "false");
  });
});
