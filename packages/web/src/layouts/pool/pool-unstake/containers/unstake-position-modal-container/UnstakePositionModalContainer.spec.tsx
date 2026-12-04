import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import UnstakePositionModalContainer from "./UnstakePositionModalContainer";

const unstakePositions = jest.fn();
const broadcastRejected = jest.fn();
const openModal = jest.fn();
const broadcastError = jest.fn();
const broadcastLoading = jest.fn();

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "caller" }, walletClient: { getWalletType: () => "ADENA" } }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions } }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ broadcastRejected, broadcastLoading, broadcastError }),
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage: (_event: string, _status: string, data: unknown) => data }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({}) }));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({}) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: () => ({ openModal }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@query/pools", () => ({
  useGetPoolList: () => ({}),
  useRefetchGetPoolDetailByPath: () => ({}),
}));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: [
      { token: { symbol: "A", path: "a", decimals: 18 }, amount: "1" },
      { token: { symbol: "B", path: "b", decimals: 6 }, amount: "1.12345678" },
    ],
  }),
}));
jest.mock("../../components/unstake-position-modal/UnstakePositionModal", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: () => void }) => <button onClick={onSubmit}>Confirm</button>,
}));

it("uses token B decimals in pending and rejected unstake messages", async () => {
  unstakePositions.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  render(<UnstakePositionModalContainer positions={[]} refetchPositions={jest.fn()} />);

  await act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });

  const expected = expect.objectContaining({ tokenBAmount: "1.123456" });
  expect(broadcastLoading).toHaveBeenCalledWith(expected);
  expect(broadcastRejected).toHaveBeenCalledWith(expected);
});

beforeEach(() => jest.clearAllMocks());

it.each(["rejected promise", "synchronous exception"])("shows the unstake error for a %s", async failure => {
  const error = new Error("Wallet unavailable");
  if (failure === "rejected promise") {
    unstakePositions.mockRejectedValueOnce(error);
  } else {
    unstakePositions.mockImplementationOnce(() => {
      throw error;
    });
  }

  render(<UnstakePositionModalContainer positions={[]} refetchPositions={jest.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });

  expect(broadcastError).toHaveBeenCalledWith(BROADCAST_ERROR_VALUE.DEFAULT);
  expect(openModal).toHaveBeenCalledTimes(1);
});
