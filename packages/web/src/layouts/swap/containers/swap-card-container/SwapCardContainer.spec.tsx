import { render } from "@testing-library/react";
import { GNS_TOKEN } from "@common/values/token-constant";
import SwapCardContainer from "./SwapCardContainer";

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/v1/gov/xgns.xGNS",
}));
const mockQuery: Record<string, string> = {};
const mockSetSwapValue = jest.fn();
const mockTokens = [
  { ...GNS_TOKEN, path: "gno.land/r/gnoswap/v1/gov/xgns.xGNS", symbol: "xGNS" },
  { ...GNS_TOKEN, path: "gno.land/r/other/xgns", symbol: "xGNS" },
];
jest.mock("jotai", () => ({ useAtomValue: () => "light" }));
jest.mock("@states/index", () => ({ ThemeState: { themeKey: {} } }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ query: mockQuery, pathname: "/swap", asPath: "/swap?test" }),
}));
jest.mock("@query/token", () => ({ useGetTokens: () => ({ data: { tokens: mockTokens } }) }));
jest.mock("@hooks/swap/data/use-swap-handler", () => ({
  useSwapHandler: () => ({ swapTokenInfo: {}, setSwapValue: mockSetSwapValue, initializeSwapTokenInputAmount: jest.fn() }),
}));
jest.mock("../../components/swap-card/SwapCard", () => () => null);

it.each(["from", "to"])("clears configured xGNS in the %s query parameter", side => {
  mockSetSwapValue.mockClear();
  mockQuery.from = side === "from" ? mockTokens[0].path : mockTokens[1].path;
  mockQuery.to = side === "to" ? mockTokens[0].path : mockTokens[1].path;
  render(<SwapCardContainer />);
  expect(mockSetSwapValue).toHaveBeenLastCalledWith(expect.objectContaining({
    tokenA: side === "from" ? null : mockTokens[1],
    tokenB: side === "to" ? null : mockTokens[1],
  }));
});
