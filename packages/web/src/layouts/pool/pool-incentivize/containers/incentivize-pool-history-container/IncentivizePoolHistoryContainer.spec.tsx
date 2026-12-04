import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import IncentivizePoolHistoryContainer from "./IncentivizePoolHistoryContainer";

const removeExternalIncentive = jest.fn();
const getPoolStakingListByAddress = jest.fn();
const broadcastRejected = jest.fn();
const broadcastError = jest.fn();
const openModal = jest.fn();

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ poolRepository: { removeExternalIncentive, getPoolStakingListByAddress } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ account: { address: "caller" } }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ broadcastError, broadcastRejected, openModal }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({}) }));
jest.mock("@query/pools", () => ({ useGetPoolDetailByPath: () => ({}) }));

const incentive = {
  poolPath: "pool",
  incentiveId: "1",
  incentiveType: "external",
  rewardToken: { path: "token", symbol: "ABC", displaySymbol: "ABC", decimals: 0 },
  startTimestamp: "2020-01-01",
  endTimestamp: "2020-01-02",
  claimableUnvestedAmount: "7",
  isRefunded: "N",
};

const otherIncentive = { ...incentive, incentiveId: "2", claimableUnvestedAmount: "3" };

async function renderClaim() {
  getPoolStakingListByAddress.mockResolvedValueOnce([incentive, otherIncentive]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GnoswapThemeProvider>
        <IncentivizePoolHistoryContainer />
      </GnoswapThemeProvider>
    </QueryClientProvider>,
  );
  return screen.findAllByRole("button", { name: "Claim" });
}

beforeEach(() => jest.clearAllMocks());

it("disables every row until the refreshed staking list arrives", async () => {
  removeExternalIncentive.mockResolvedValueOnce({ code: 0 });
  const [claimed, other] = await renderClaim();
  let finishRefetch!: (rows: (typeof incentive)[]) => void;
  getPoolStakingListByAddress.mockReturnValueOnce(new Promise(resolve => (finishRefetch = resolve)));
  fireEvent.click(claimed);

  await waitFor(() => expect(getPoolStakingListByAddress).toHaveBeenNthCalledWith(2, "caller"));
  await waitFor(() => expect(claimed).toBeDisabled());
  expect(other).toBeDisabled();
  finishRefetch([{ ...incentive, claimableUnvestedAmount: "0" }, otherIncentive]);

  await waitFor(() => expect(screen.queryByText("7 ABC")).not.toBeInTheDocument());
  expect(claimed).toBeDisabled();
  expect(other).toBeEnabled();
  expect(openModal).not.toHaveBeenCalled();
});

it.each([4000, 1, new Error("wallet unavailable")])("shows feedback for %s and allows retry", async result => {
  if (result instanceof Error) {
    removeExternalIncentive.mockRejectedValueOnce(result);
  } else {
    removeExternalIncentive.mockResolvedValueOnce({ code: result });
  }
  const [button] = await renderClaim();
  fireEvent.click(button);

  await waitFor(() => expect(openModal).toHaveBeenCalledTimes(1));
  if (result === 4000) {
    expect(broadcastRejected).toHaveBeenCalled();
  } else {
    expect(broadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.DEFAULT);
  }
  await waitFor(() => expect(button).toBeEnabled());
  removeExternalIncentive.mockResolvedValueOnce({ code: 4000 });
  fireEvent.click(button);
  await waitFor(() => expect(openModal).toHaveBeenCalledTimes(2));
  expect(removeExternalIncentive).toHaveBeenNthCalledWith(2, { poolPath: "pool", incentiveID: "1" });
});
