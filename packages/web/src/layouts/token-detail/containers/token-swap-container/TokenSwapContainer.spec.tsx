import { render } from "@testing-library/react";

import useCustomRouter from "@hooks/common/use-custom-router";
import { useSwapHandler } from "@hooks/swap/data/use-swap-handler";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import type { TokenModel } from "@models/token/token-model";
import type { TokenSwapProps } from "../../components/token-swap/TokenSwap";
import { useGetToken } from "@query/token";

import TokenSwapContainer from "./TokenSwapContainer";

let mockSwapExtensionTokens: TokenModel[] = [];
const mockTokenSwap = jest.fn<null, [TokenSwapProps]>(() => null);

jest.mock("jotai", () => ({ useAtomValue: () => "light" }));
jest.mock("@states/index", () => ({ ThemeState: { themeKey: {} } }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@hooks/swap/data/use-swap-handler", () => ({ useSwapHandler: jest.fn() }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: jest.fn() }));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => ({ swapExtensionTokens: mockSwapExtensionTokens }),
}));
jest.mock("@query/token", () => ({ useGetToken: jest.fn() }));
jest.mock("@components/common/setting-menu-modal/SettingMenuModal", () => () => null);
jest.mock("../../components/token-swap/TokenSwap", () => (props: TokenSwapProps) => mockTokenSwap(props));

type TokenFixture = Pick<TokenModel, "path" | "type" | "name" | "symbol" | "displaySymbol"> &
  Partial<Pick<TokenModel, "wrappedPath">>;
type MockSwapValue = {
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  type: "EXACT_IN";
};

const makeToken = (token: TokenFixture): TokenModel => ({
  ...token,
  chainId: "dev.gnoswap",
  createdAt: "0001-01-01T00:00:00Z",
  decimals: 6,
  logoURI: "",
  priceID: token.path,
});

const wrappedGnotPath = "gno.land/r/gnoland/wugnot";
const native = makeToken({
  path: "ugnot",
  wrappedPath: wrappedGnotPath,
  type: "Native",
  name: "Gno.land",
  symbol: "GNOT",
  displaySymbol: "GNOT",
});
const wrapped = makeToken({
  path: wrappedGnotPath,
  type: "GRC20",
  name: "Wrapped GNOT",
  symbol: "WUGNOT",
  displaySymbol: "WUGNOT",
});
const wrappedBubble = makeToken({
  path: "gno.land/r/g1leu8d2vsplhehcfkjg50mwgdpxdkt8tztu95wr/wbubble.BUBBLE",
  type: "GRC20",
  name: "Wrapped BUBBLE",
  symbol: "BUBBLE",
  displaySymbol: "wBUBBLE",
});
const originBubble = makeToken({
  path: "gno.land/r/g1leu8d2vsplhehcfkjg50mwgdpxdkt8tztu95wr/bubble",
  type: "GRC20",
  name: "BUBBLE",
  symbol: "BUBBLE",
  displaySymbol: "BUBBLE",
});
const gns = makeToken({
  path: "gno.land/r/gnoswap/gns",
  type: "GRC20",
  name: "GnoSwap",
  symbol: "GNS",
  displaySymbol: "GNS",
});

const getLastTokenSwapProps = (): TokenSwapProps => {
  const lastCall = mockTokenSwap.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error("TokenSwap was not rendered");
  }
  return lastCall[0];
};

beforeEach(() => {
  mockSwapExtensionTokens = [];
  mockTokenSwap.mockClear();
});

it.each([
  ["wrap", native, wrapped],
  ["unwrap", wrapped, native],
])("keeps distinct GNOT and WUGNOT identities for %s on the token page", (_action, from, to) => {
  let swapValue: MockSwapValue = { tokenA: null, tokenB: null, type: "EXACT_IN" };
  const setSwapValue = jest.fn(updater => {
    swapValue = typeof updater === "function" ? updater(swapValue) : updater;
  });

  (useCustomRouter as jest.Mock).mockReturnValue({
    query: { tokenA: from.path, path: to.path },
    getTokenPath: () => to.path,
    getParameter: () => from.path,
  });
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: path === native.path ? native : path === wrapped.path ? wrapped : undefined,
  }));
  (useGnotToGnot as jest.Mock).mockReturnValue({
    getGnotPath: (token: TokenModel) => (token.path === wrapped.path ? { ...native } : token),
  });
  (useSwapHandler as jest.Mock).mockReturnValue({
    setSwapValue,
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    swapValue,
  });

  render(<TokenSwapContainer />);

  expect(swapValue.tokenA?.path).toBe(from.path);
  expect(swapValue.tokenB?.path).toBe(to.path);
  expect(swapValue.tokenA?.path).not.toBe(swapValue.tokenB?.path);
});

it("keeps a lower origin selection in the lower slot after token-page navigation", () => {
  let routePath = native.path;
  let routeTokenAPath: string | null = wrappedBubble.path;
  let swapValue: MockSwapValue = {
    tokenA: wrappedBubble,
    tokenB: native,
    type: "EXACT_IN",
  };
  const setSwapValue = jest.fn(updater => {
    swapValue = typeof updater === "function" ? updater(swapValue) : updater;
  });
  const changeTokenB = jest.fn((token: TokenModel) => {
    swapValue = { ...swapValue, tokenB: token };
  });
  const movePage = jest.fn((_page, params: { path: string; tokenA?: string }) => {
    routePath = params.path;
    routeTokenAPath = params.tokenA ?? null;
  });
  mockSwapExtensionTokens = [originBubble];
  (useCustomRouter as jest.Mock).mockImplementation(() => ({
    query: { path: routePath, tokenA: routeTokenAPath },
    getTokenPath: () => routePath,
    getParameter: () => routeTokenAPath,
    movePage,
  }));
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: [native, wrappedBubble].find(token => token.path === path),
  }));
  (useGnotToGnot as jest.Mock).mockReturnValue({
    getGnotPath: (token: TokenModel) => token,
  });
  (useSwapHandler as jest.Mock).mockImplementation(() => ({
    setSwapValue,
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    changeTokenB,
    swapTokenInfo: { tokenA: swapValue.tokenA, tokenB: swapValue.tokenB },
    swapValue,
  }));
  const { unmount } = render(<TokenSwapContainer />);
  const tokenSwapProps = getLastTokenSwapProps();

  tokenSwapProps.changeTokenB(originBubble);
  unmount();
  swapValue = {
    tokenA: null,
    tokenB: null,
    type: "EXACT_IN",
  };
  const remounted = render(<TokenSwapContainer />);
  remounted.rerender(<TokenSwapContainer />);
  const remountedTokenSwapProps = getLastTokenSwapProps();

  expect(remountedTokenSwapProps.additionalTokenATokens).toContain(originBubble);

  expect(movePage).toHaveBeenCalledWith("TOKEN", {
    path: wrappedBubble.path,
    tokenA: wrappedBubble.path,
  });
  expect(swapValue.tokenA).toBe(wrappedBubble);
  expect(swapValue.tokenB).toBe(originBubble);
});

it("routes a selected origin token through its wrapper when the counter token changes", () => {
  let routePath = native.path;
  let routeTokenAPath: string | null = null;
  let swapValue: MockSwapValue = {
    tokenA: originBubble,
    tokenB: native,
    type: "EXACT_IN",
  };
  const setSwapValue = jest.fn(updater => {
    swapValue = typeof updater === "function" ? updater(swapValue) : updater;
  });
  const changeTokenB = jest.fn((token: TokenModel) => {
    swapValue = { ...swapValue, tokenA: wrappedBubble, tokenB: token };
  });
  const movePage = jest.fn((_page, params: { path: string; tokenA?: string }) => {
    routePath = params.path;
    routeTokenAPath = params.tokenA ?? null;
  });
  mockSwapExtensionTokens = [originBubble];
  (useCustomRouter as jest.Mock).mockImplementation(() => ({
    query: { path: routePath, tokenA: routeTokenAPath },
    getTokenPath: () => routePath,
    getParameter: () => routeTokenAPath,
    movePage,
  }));
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: [native, wrapped, wrappedBubble].find(token => token.path === path),
  }));
  (useGnotToGnot as jest.Mock).mockReturnValue({
    getGnotPath: (token: TokenModel) => token,
  });
  (useSwapHandler as jest.Mock).mockImplementation(() => ({
    setSwapValue,
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    changeTokenB,
    swapTokenInfo: { tokenA: swapValue.tokenA, tokenB: swapValue.tokenB },
    swapValue,
  }));
  const { unmount } = render(<TokenSwapContainer />);
  const tokenSwapProps = getLastTokenSwapProps();

  tokenSwapProps.changeTokenB(wrapped);
  unmount();
  swapValue = {
    tokenA: null,
    tokenB: null,
    type: "EXACT_IN",
  };
  render(<TokenSwapContainer />);

  expect(movePage).toHaveBeenCalledWith("TOKEN", {
    path: wrapped.path,
    tokenA: wrappedBubble.path,
  });
  expect(swapValue.tokenA).toBe(wrappedBubble);
  expect(swapValue.tokenB).toBe(wrapped);
});

it("persists both sides when switching a regular pair on the token page", () => {
  let routePath = gns.path;
  let routeTokenAPath: string | null = wrappedBubble.path;
  let swapValue: MockSwapValue = {
    tokenA: wrappedBubble,
    tokenB: gns,
    type: "EXACT_IN",
  };
  const setSwapValue = jest.fn(updater => {
    swapValue = typeof updater === "function" ? updater(swapValue) : updater;
  });
  const switchSwapDirection = jest.fn(() => {
    swapValue = {
      ...swapValue,
      tokenA: swapValue.tokenB,
      tokenB: swapValue.tokenA,
    };
  });
  const movePage = jest.fn((_page, params: { path: string; tokenA?: string }) => {
    routePath = params.path;
    routeTokenAPath = params.tokenA ?? null;
  });
  const movePageWithTokenPath = jest.fn((_page, tokenPath: string) => {
    routePath = tokenPath;
    routeTokenAPath = null;
  });
  mockSwapExtensionTokens = [originBubble];
  (useCustomRouter as jest.Mock).mockImplementation(() => ({
    query: { path: routePath, tokenA: routeTokenAPath },
    getTokenPath: () => routePath,
    getParameter: () => routeTokenAPath,
    movePage,
    movePageWithTokenPath,
  }));
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: [gns, wrappedBubble].find(token => token.path === path),
  }));
  (useGnotToGnot as jest.Mock).mockReturnValue({
    getGnotPath: (token: TokenModel) => token,
  });
  (useSwapHandler as jest.Mock).mockImplementation(() => ({
    setSwapValue,
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    switchSwapDirection,
    swapTokenInfo: { tokenA: swapValue.tokenA, tokenB: swapValue.tokenB },
    swapValue,
  }));
  const { unmount } = render(<TokenSwapContainer />);
  const tokenSwapProps = getLastTokenSwapProps();
  expect(tokenSwapProps.additionalTokenATokens).not.toContain(originBubble);
  expect(tokenSwapProps.additionalTokenBTokens).toContain(originBubble);

  tokenSwapProps.switchSwapDirection();
  unmount();
  swapValue = {
    tokenA: null,
    tokenB: null,
    type: "EXACT_IN",
  };
  render(<TokenSwapContainer />);

  expect(movePage).toHaveBeenCalledWith("TOKEN", {
    path: wrappedBubble.path,
    tokenA: gns.path,
  });
  expect(swapValue.tokenA).toBe(gns);
  expect(swapValue.tokenB).toBe(wrappedBubble);
});

it("does not expose an origin token in its wrapper's selector when the opposite side is empty", () => {
  const swapValue: MockSwapValue = {
    tokenA: wrappedBubble,
    tokenB: null,
    type: "EXACT_IN",
  };
  mockSwapExtensionTokens = [originBubble];
  (useCustomRouter as jest.Mock).mockReturnValue({
    query: { tokenA: wrappedBubble.path },
    getTokenPath: () => null,
    getParameter: () => wrappedBubble.path,
  });
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: path === wrappedBubble.path ? wrappedBubble : undefined,
  }));
  (useSwapHandler as jest.Mock).mockReturnValue({
    setSwapValue: jest.fn(),
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    swapTokenInfo: { tokenA: swapValue.tokenA, tokenB: swapValue.tokenB },
    swapValue,
  });

  render(<TokenSwapContainer />);
  const tokenSwapProps = getLastTokenSwapProps();

  expect(tokenSwapProps.additionalTokenATokens).not.toContain(originBubble);
  expect(tokenSwapProps.additionalTokenBTokens).toContain(originBubble);
});

it.each([
  ["not tradable", false, null],
  ["tradable", true, "gno.land/r/gnoswap/gov/xgns"],
])("starts from the token named in the link only when it is %s", (_label, tradable, expectedTokenAPath) => {
  const linked = {
    ...makeToken({
      path: "gno.land/r/gnoswap/gov/xgns",
      type: "GRC20",
      name: "xGNS",
      symbol: "xGNS",
      displaySymbol: "xGNS",
    }),
    tradable,
  };
  let swapValue: MockSwapValue = { tokenA: null, tokenB: null, type: "EXACT_IN" };
  const setSwapValue = jest.fn(updater => {
    swapValue = typeof updater === "function" ? updater(swapValue) : updater;
  });
  (useCustomRouter as jest.Mock).mockReturnValue({
    query: { tokenA: linked.path, path: gns.path },
    getTokenPath: () => gns.path,
    getParameter: () => linked.path,
  });
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: path === linked.path ? linked : path === gns.path ? gns : undefined,
  }));
  (useGnotToGnot as jest.Mock).mockReturnValue({ getGnotPath: (token: TokenModel) => token });
  (useSwapHandler as jest.Mock).mockReturnValue({
    setSwapValue,
    setTokenAAmount: jest.fn(),
    initializeSwapTokenInputAmount: jest.fn(),
    swapValue,
  });

  render(<TokenSwapContainer />);

  expect(swapValue.tokenA?.path ?? null).toBe(expectedTokenAPath);
  expect(swapValue.tokenB?.path).toBe(gns.path);
});

it.each([true, false])("clears only a matching stale sell token after metadata arrives (matches=%s)", matches => {
  const rejected = { ...wrappedBubble, tradable: false };
  const previous = matches ? wrappedBubble : native;
  let swapValue: MockSwapValue = { tokenA: previous, tokenB: null, type: "EXACT_IN" };
  let metadataReady = false;
  (useCustomRouter as jest.Mock).mockReturnValue({
    query: { tokenA: rejected.path, path: gns.path },
    getTokenPath: () => gns.path,
    getParameter: () => rejected.path,
  });
  (useGetToken as jest.Mock).mockImplementation((path: string) => ({
    data: path === gns.path ? gns : metadataReady ? rejected : undefined,
  }));
  (useSwapHandler as jest.Mock).mockReturnValue({
    swapValue,
    setSwapValue: (update: (prev: MockSwapValue) => MockSwapValue) => {
      swapValue = update(swapValue);
    },
    initializeSwapTokenInputAmount: jest.fn(),
  });
  const view = render(<TokenSwapContainer />);
  expect(swapValue.tokenA).toBe(previous);
  metadataReady = true;
  view.rerender(<TokenSwapContainer />);
  expect(swapValue.tokenA).toBe(matches ? null : previous);
  expect(swapValue.tokenB).toBe(gns);
});
