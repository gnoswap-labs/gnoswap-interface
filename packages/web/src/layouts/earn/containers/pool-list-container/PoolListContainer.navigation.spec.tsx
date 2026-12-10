import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import React from "react";

import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { PoolPage, PoolPageParams } from "@repositories/pool/pool-repository";

import PoolListContainer from "./PoolListContainer";

const mockGetPoolPage = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { getPoolPage: mockGetPoolPage } }),
}));
jest.mock("@hooks/common/use-click-outside", () => ({
  __esModule: true,
  default: () => [{ current: null }, false, jest.fn()],
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => ({ data: {} }) }));
jest.mock("../../components/pool-list/pool-list-header/PoolListHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/pool-list/pool-list-table/pool-info/PoolInfo", () => ({
  __esModule: true,
  default: ({ pool }: { pool: { poolId: string } }) => <div>{pool.poolId}</div>,
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

it("keeps real pagination usable when an uncached pool page fails", async () => {
  const failedPage = Promise.withResolvers<PoolPage>();
  const firstPage = { items: [{ ...initialPool, id: "first-pool", poolPath: "first-pool" }], totalCount: 21 };
  mockGetPoolPage.mockImplementation((params: PoolPageParams) =>
    params.page === 1 ? Promise.resolve(firstPage) : failedPage.promise,
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });

  render(
    <Provider>
      <GnoswapThemeProvider>
        <QueryClientProvider client={client}>
          <PoolListContainer />
        </QueryClientProvider>
      </GnoswapThemeProvider>
    </Provider>,
  );

  await screen.findByText("first-pool");
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(screen.queryByText("first-pool")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "2" })).toHaveClass("selected");
  await act(async () => failedPage.reject(new Error("unavailable")));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Error:issues"));
  expect(screen.getByRole("button", { name: "Pool:chart.retry" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "1" }));
  await screen.findByText("first-pool");
  expect(screen.getByRole("button", { name: "1" })).toHaveClass("selected");
});
