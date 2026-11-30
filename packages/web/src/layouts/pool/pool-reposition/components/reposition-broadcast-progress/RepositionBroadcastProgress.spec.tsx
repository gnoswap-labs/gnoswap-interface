import { fireEvent, render, screen } from "@testing-library/react";

import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import RepositionBroadcastProgress from "./RepositionBroadcastProgress";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-invalidate-queries", () => ({
  useInvalidateQueries: () => ({ invalidateQueryKey: jest.fn() }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({}) }));

it("shows swap errors and retries only the swap after liquidity has been removed", async () => {
  const removePosition = jest.fn().mockResolvedValue({ code: 0, data: { hash: "remove" } });
  const swapRemainToken = jest
    .fn()
    .mockRejectedValueOnce(new Error("Swap quote unavailable"))
    .mockResolvedValueOnce({ code: 5000, message: "Wallet rejected the gas estimate", data: null });
  const reposition = jest.fn();

  render(
    <GnoswapThemeProvider>
      <RepositionBroadcastProgress
        tokenA={initialPool.tokenA}
        tokenB={initialPool.tokenB}
        swapAtoB={false}
        isSkipSwap={false}
        removePosition={removePosition}
        swapRemainToken={swapRemainToken}
        reposition={reposition}
        refetchPositions={jest.fn()}
      />
    </GnoswapThemeProvider>,
  );
  await screen.findByText(/Swap quote unavailable/, {}, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "Reposition:repos.action.retry" }));
  await screen.findByText(/Wallet rejected the gas estimate/);
  expect(screen.queryByText(/Swap quote unavailable/)).toBeNull();
  expect(removePosition).toHaveBeenCalledTimes(1);
  expect(reposition).not.toHaveBeenCalled();
});
