import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { useGetPoolSqrtPriceX96 } from "./use-get-pool-sqrt-price-x96";

const getPoolSqrtPriceX96 = jest.fn();
const context = { currentChainId: "chain-a", poolRepository: { getPoolSqrtPriceX96 } };

jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: () => context }));

it("fetches the same pool on the new chain without displaying the previous price", async () => {
  getPoolSqrtPriceX96.mockResolvedValueOnce(100n).mockResolvedValueOnce(200n);
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const mount = () => renderHook(() => useGetPoolSqrtPriceX96("pool"), { wrapper });

  const first = mount();
  await waitFor(() => expect(first.result.current.data).toBe(100n));
  first.unmount();

  context.currentChainId = "chain-b";
  const second = mount();
  expect(second.result.current.data).toBeUndefined();
  await waitFor(() => expect(second.result.current.data).toBe(200n));
});
