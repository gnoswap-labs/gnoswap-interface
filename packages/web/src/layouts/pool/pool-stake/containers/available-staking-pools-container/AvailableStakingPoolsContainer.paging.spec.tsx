import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { PoolPage, PoolPageParams } from "@repositories/pool/pool-repository";

import AvailableStakingPoolsContainer from "./AvailableStakingPoolsContainer";

const mockGetPoolPage = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage } }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/common/use-prefetch-navigation", () => ({ usePrefetchNavigation: () => ({ prefetch: jest.fn() }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));

const pool = (symbol: string) => ({
  ...initialPool,
  id: symbol,
  poolPath: symbol,
  fee: "3000",
  tokenA: { ...initialPool.tokenA, name: symbol, symbol, displaySymbol: symbol, path: symbol },
  tokenB: { ...initialPool.tokenB, name: "GNS", symbol: "GNS", displaySymbol: "GNS", path: "GNS" },
});

it("preserves page and focus through an uncached failure and retry without displaying the previous rows", async () => {
  const firstAttempt = Promise.withResolvers<PoolPage>();
  const retryAttempt = Promise.withResolvers<PoolPage>();
  let pageTwoCalls = 0;
  mockGetPoolPage.mockImplementation((params: PoolPageParams) => {
    if (params.page === 1) return Promise.resolve({ items: [pool("FIRST")], totalCount: 11 });
    return ++pageTwoCalls === 1 ? firstAttempt.promise : retryAttempt.promise;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });

  render(
    <GnoswapThemeProvider>
      <QueryClientProvider client={client}>
        <AvailableStakingPoolsContainer />
      </QueryClientProvider>
    </GnoswapThemeProvider>,
  );

  await screen.findByText("FIRST/GNS");
  const pageTwo = screen.getByRole("button", { name: "2" });
  pageTwo.focus();
  fireEvent.click(pageTwo);
  expect(pageTwo).toHaveFocus();
  expect(pageTwo).toHaveClass("selected");
  expect(pageTwo).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByText("FIRST/GNS")).not.toBeInTheDocument();

  await act(async () => firstAttempt.reject(new Error("unavailable")));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Error:issues"));
  expect(pageTwo).toHaveFocus();
  expect(pageTwo).toHaveClass("selected");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  await waitFor(() => expect(pageTwoCalls).toBe(2));
  expect(pageTwo).toHaveFocus();
  expect(pageTwo).toHaveClass("selected");
  expect(pageTwo).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByText("FIRST/GNS")).not.toBeInTheDocument();

  await act(async () => retryAttempt.resolve({ items: [pool("SECOND")], totalCount: 11 }));
  await screen.findByText("SECOND/GNS");
  expect(pageTwo).toHaveFocus();
  expect(pageTwo).toHaveClass("selected");
  expect(pageTwo).not.toHaveAttribute("aria-disabled");
});
