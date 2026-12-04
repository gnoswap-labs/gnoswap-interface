import { renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";
import { GNS_TOKEN } from "@common/values/token-constant";
import { SwapState } from "@states/index";
import { useOrderQueryTokens } from "./use-order-query-tokens";

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/v1/gov/xgns.xGNS",
}));
const mockQuery: Record<string, string> = {};
const mockTokens = [
  { ...GNS_TOKEN, path: "gno.land/r/gnoswap/v1/gov/xgns.xGNS", symbol: "xGNS" },
  { ...GNS_TOKEN, path: "gno.land/r/other/xgns", symbol: "xGNS" },
];
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ query: mockQuery }) }));
jest.mock("@query/token", () => ({ useGetTokens: () => ({ data: { tokens: mockTokens } }) }));

it.each(["from", "to"])("does not select xGNS from the %s URL parameter", side => {
  mockQuery.from = side === "from" ? mockTokens[0].path : mockTokens[1].path;
  mockQuery.to = side === "to" ? mockTokens[0].path : mockTokens[1].path;
  const store = createStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
  renderHook(() => useOrderQueryTokens(), { wrapper });
  const selected = store.get(SwapState.swap);
  expect(side === "from" ? selected.tokenA : selected.tokenB).toBeNull();
  expect(side === "from" ? selected.tokenB : selected.tokenA).toEqual(mockTokens[1]);
});
