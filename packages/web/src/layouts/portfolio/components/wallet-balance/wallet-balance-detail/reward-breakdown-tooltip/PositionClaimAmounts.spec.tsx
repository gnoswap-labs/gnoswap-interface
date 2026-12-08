import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QUERY_KEY } from "@query/query-keys";
import { PositionClaimAmounts } from "./PositionClaimAmounts";

const lookup = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { getPositionRewardsByAddressAndId: lookup } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ currentChainId: "chain", availNetwork: true }) }));

it("shares one position lookup, sums staking sources by path, and falls back to symbols after a failed refresh", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const row = (amount: string) => ({ tokenPath: "gns", amount });
  lookup.mockResolvedValueOnce({ claimable: { swapFee: [row("2500000")], internalReward: [row("750000")], externalReward: [row("500000")] } });
  const props = { address: "wallet", positionId: "17", tokens: [{ path: "gns", label: "GNS", decimals: 6 }] };
  render(<QueryClientProvider client={client}>
    <div><PositionClaimAmounts {...props} swapFees /></div>
    <div><PositionClaimAmounts {...props} swapFees={false} /></div>
  </QueryClientProvider>);
  expect(screen.getAllByText("GNS")).toHaveLength(2);
  expect(await screen.findByText("2.5 GNS")).toBeInTheDocument();
  expect(screen.getByText("1.25 GNS")).toBeInTheDocument();
  expect(lookup).toHaveBeenCalledTimes(1);
  lookup.mockRejectedValueOnce(new Error("Unavailable"));
  await client.invalidateQueries({ queryKey: [QUERY_KEY.positionRewards] });
  await waitFor(() => expect(screen.getAllByText("GNS")).toHaveLength(2));
  expect(lookup).toHaveBeenCalledTimes(2);
});
