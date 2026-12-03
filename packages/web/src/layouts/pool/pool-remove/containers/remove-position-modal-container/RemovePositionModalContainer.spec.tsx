import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import RemovePositionModalContainer from "./RemovePositionModalContainer";

const removeLiquidity = jest.fn();
const broadcastRejected = jest.fn();
const broadcastError = jest.fn();
const openModal = jest.fn();
const clearModal = jest.fn();

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "caller" }, walletClient: { getWalletType: () => "ADENA" } }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { removeLiquidity } }),
}));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({ broadcastRejected, broadcastError, broadcastLoading: jest.fn() }),
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage: (_event: string, _status: string, data: unknown) => data }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => clearModal }));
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
jest.mock("../../components/remove-position-modal/RemovePositionModal", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: () => void }) => <button onClick={onSubmit}>Confirm</button>,
}));

it.each([
  [ERROR_VALUE.TRANSACTION_REJECTED.status, broadcastRejected, broadcastError],
  [ERROR_VALUE.TRANSACTION_FAILED.status, broadcastError, broadcastRejected],
] as const)("opens the transaction modal with the correct feedback for code %i", async (code, expected, unexpected) => {
  jest.clearAllMocks();
  removeLiquidity.mockResolvedValue({ code });
  render(
    <RemovePositionModalContainer
      selectedPositions={[]}
      allPosition={[]}
      positionLiquidities={{}}
      refetchPositions={jest.fn()}
    />,
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });

  expect(expected).toHaveBeenCalledTimes(1);
  expect(unexpected).not.toHaveBeenCalled();
  expect(openModal).toHaveBeenCalledTimes(1);
  expect(clearModal).not.toHaveBeenCalled();
});
