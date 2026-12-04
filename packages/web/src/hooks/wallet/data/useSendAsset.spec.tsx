import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";
import { GNS_TOKEN } from "@common/values/token-constant";
import useSendAsset from "./useSendAsset";

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/v1/gov/xgns.xGNS",
}));
const mockTransfer = jest.fn();
jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: () => ({ walletRepository: { transferGRC20Token: mockTransfer } }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateBalances: jest.fn(), refetchGrc20Balances: jest.fn() }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ broadcastLoading: jest.fn(), broadcastSuccess: jest.fn(), broadcastError: jest.fn(), broadcastRejected: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));

it("blocks sending configured xGNS but allows a different token with the same symbol", async () => {
  mockTransfer.mockReset().mockResolvedValue({ code: 0, data: { hash: "hash" } });
  const store = createStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
  const { result } = renderHook(() => useSendAsset(), { wrapper });
  const token = { ...GNS_TOKEN, symbol: "xGNS", path: "gno.land/r/gnoswap/v1/gov/xgns.xGNS" };
  const request = { token, tokenAmount: "1", fromAddress: "from", toAddress: "to" };
  let sent: boolean | undefined;
  await act(async () => { sent = await result.current.onSubmit(request, "GRC20"); });
  expect(sent).toBe(false);
  expect(mockTransfer).not.toHaveBeenCalled();
  await act(async () => { sent = await result.current.onSubmit({ ...request, token: { ...token, path: "gno.land/r/other/xgns" } }, "GRC20"); });
  expect(sent).toBe(true);
  expect(mockTransfer).toHaveBeenCalledTimes(1);
});
