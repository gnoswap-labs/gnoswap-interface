import { render, screen } from "@testing-library/react";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import BestPoolsContainer from "./BestPoolsContainer";

const poolPath = "gno.land/r/demo/a:gno.land/r/demo/b:3000";
const tokenA = { path: "gno.land/r/demo/a", name: "A", symbol: "A", displaySymbol: "A", logoURI: "" };
const tokenB = { path: "gno.land/r/demo/b", name: "B", symbol: "B", displaySymbol: "B", logoURI: "" };

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getTokenPath: () => "gno.land/r/demo/a" }),
}));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ wugnotPath: "wrapped", getGnotPath: (value: unknown) => value }),
}));
jest.mock("@query/token", () => ({
  useGetTokenDetails: () => ({
    data: { bestPools: [{ poolPath, tokenA, tokenB, fee: "3000", tvlUsd: "100", apr: "5" }] },
    isLoading: false,
  }),
  useGetToken: () => ({ data: tokenA }),
  useGetChainInfo: () => ({ isLoading: false }),
  useGetTokens: () => ({ isLoading: false }),
}));

describe("BestPoolsContainer", () => {
  it("links each best pool using the path already returned by token details", () => {
    render(<GnoswapThemeProvider><BestPoolsContainer /></GnoswapThemeProvider>);
    const href = screen.getByRole("link").getAttribute("href");
    expect(href).toContain("/earn/pool?");
    expect(new URL(href!, "http://localhost").searchParams.get("poolPath")).toBe(poolPath);
  });
});
