import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { SwapExtension } from "@resources/swap-extension";
import { useGetSwapExtensionBalances } from "./use-get-swap-extension-balance";

const wallet = { currentChainId: "chain-a" };
const evaluateExpression = jest.fn();
const extension = {
  originTokenPath: "gno.land/r/example/token",
  originRoutes: { balance: { function: "BalanceOf", inputs: ["$address"] } },
} as SwapExtension;
const extensions = [extension];

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => wallet }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ rpcProvider: { evaluateExpression } }),
}));
jest.mock("@utils/rpc-utils", () => ({
  makeABCIParams: (_name: string, inputs: string[]) => inputs,
  evaluateExpressionToIntegerString: (response: string) => response,
}));

describe("swap extension wallet balances", () => {
  it("never carries a same-address balance across chains", async () => {
    wallet.currentChainId = "chain-a";
    evaluateExpression.mockReset().mockResolvedValueOnce("100");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(() => useGetSwapExtensionBalances(extensions, "g1same"), { wrapper });
    await waitFor(() => expect(result.current.data[extension.originTokenPath]).toBe("100"));
    let resolveBalance: (value: string) => void = () => undefined;
    evaluateExpression.mockReturnValue(new Promise(resolve => { resolveBalance = resolve; }));
    wallet.currentChainId = "chain-b";
    rerender();
    expect(result.current.data[extension.originTokenPath]).toBeUndefined();
    await act(async () => resolveBalance("7"));
    await waitFor(() => expect(result.current.data[extension.originTokenPath]).toBe("7"));
  });
});
