import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";

import { ERROR_VALUE } from "@common/errors/adena";
import ModalContainer from "@containers/modal-container/ModalContainer";
import * as broadcastHooks from "@hooks/common/use-broadcast-handler";
import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DexEvent } from "@repositories/common";
import { CommonState } from "@states/index";
import { showTransactionApprovalModal } from "@utils/transaction-utils";

const unstakePositions = jest.fn();
const getWalletType = jest.fn();
const getAddress = jest.fn((): string | undefined => "caller");
const enqueueEvent = jest.fn();
const push = jest.fn();
const getMessage = jest.fn((_event: string, _status: string, data: object, txHash?: string) => ({ ...data, txHash }));

const pooledTokenInfos = [
  { token: { symbol: "A", path: "a", decimals: 18 }, amount: "<0.01" },
  { token: { symbol: "B", path: "b", decimals: 6 }, amount: "1.123456" },
];
const getPooledTokenInfos = jest.fn(() => pooledTokenInfos);

jest.mock("@hooks/common/use-broadcast-handler", () => ({
  ...jest.requireActual("@hooks/common/use-broadcast-handler"),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: getAddress() }, walletClient: { getWalletType } }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions }, poolRepository: { getPools: async () => [] } }),
}));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));
jest.mock("@containers/transaction-approval-modal-container/TransactionApprovalModalContainer", () => ({
  __esModule: true,
  default: ({ onReject }: { onReject: () => void }) => <button onClick={onReject}>Reject</button>,
}));
jest.mock("@hooks/common/use-message", () => ({
  useMessage: () => ({ getMessage }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ asPath: "/pool/example/unstake", push }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: getPooledTokenInfos(),
  }),
}));
jest.mock("../../components/unstake-position-modal/UnstakePositionModal", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: () => void }) => <button onClick={onSubmit}>Confirm</button>,
}));

function UnstakePage() {
  const { openModal } = useUnstakePositionModal({
    positions: [],
    selectedIds: [],
    refetchPositions: jest.fn(),
  });
  return <button onClick={openModal}>Unstake</button>;
}

function openUnstakeForm() {
  const store = createStore();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Provider store={store}>
        <GnoswapThemeProvider>
          <UnstakePage />
          <ModalContainer />
        </GnoswapThemeProvider>
      </Provider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  return store;
}

function closeResultAndExpectToStay() {
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
}

beforeEach(() => {
  jest.clearAllMocks();
  getAddress.mockReturnValue("caller");
});
afterEach(() => jest.restoreAllMocks());

it.each([
  [ERROR_VALUE.TRANSACTION_REJECTED.status, "Modal:confirm.general.rejected.title", 0],
  [ERROR_VALUE.TRANSACTION_FAILED.status, "Modal:confirm.general.failed.title", 1],
  [5000, "Modal:confirm.general.failed.title", 0],
  [1000, "Modal:confirm.general.failed.title", 0],
] as const)("shows the unstake result for Adena code %i", async (code, title, eventCount) => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code });
  openUnstakeForm();

  expect(await screen.findByText(title)).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(eventCount);
  closeResultAndExpectToStay();
});

it("preserves formatted amounts and token B precision in pending and rejected unstake messages", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  const expected = expect.objectContaining({ tokenAAmount: "<0.01", tokenBAmount: "1.123456" });
  expect(getMessage).toHaveBeenCalledWith(DexEvent.UNSTAKE, "pending", expected);
  expect(getMessage).toHaveBeenCalledWith(DexEvent.UNSTAKE, "error", expected);
});

it.each([
  ["hash", "Modal:confirm.general.submitted.title"],
  [undefined, "Modal:confirm.general.failed.title"],
] as const)("navigates to the pool detail after closing a successful unstake with hash %s", async (hash, title) => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: { hash } });
  openUnstakeForm();

  expect(await screen.findByText(title, {}, { timeout: 2000 })).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(1);
  expect(enqueueEvent).toHaveBeenCalledWith(expect.objectContaining({ txHash: hash }));
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).toHaveBeenCalledWith("/pool/example");
});

it("shows the unstake result after the user rejects social-wallet approval", async () => {
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  unstakePositions.mockImplementationOnce(async () => {
    const approved = await showTransactionApprovalModal({
      chain_id: "test",
      account_number: "0",
      sequence: "0",
      fee: { gas: "1", amount: [] },
      msgs: [],
      memo: "",
    });
    return { code: approved ? 0 : ERROR_VALUE.TRANSACTION_REJECTED.status };
  });
  openUnstakeForm();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  closeResultAndExpectToStay();
});

it.each(["rejected promise", "synchronous exception", "null result"])(
  "shows the unstake error for a %s",
  async failure => {
    const logError = jest.spyOn(console, "error").mockReturnValue(undefined);
    const error = new Error("Wallet unavailable");
    if (failure === "rejected promise") {
      unstakePositions.mockRejectedValueOnce(error);
    } else if (failure === "null result") {
      unstakePositions.mockResolvedValueOnce(null);
    } else {
      unstakePositions.mockImplementationOnce(() => {
        throw error;
      });
    }

    getWalletType.mockReturnValue("SOCIAL_WALLET");
    openUnstakeForm();

    expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
    if (failure !== "null result") {
      expect(logError).toHaveBeenCalledWith(expect.any(String), error);
    }
    expect(enqueueEvent).not.toHaveBeenCalled();
    closeResultAndExpectToStay();
  },
);

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  const useBroadcastHandler = broadcastHooks.useBroadcastHandler;
  const broadcastLoading = jest.fn();
  jest.spyOn(broadcastHooks, "useBroadcastHandler").mockImplementation(() => ({
    ...useBroadcastHandler(),
    broadcastLoading,
  }));
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(broadcastLoading).not.toHaveBeenCalled();
  expect(unstakePositions).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});

it("keeps the form open without submitting or showing a transaction modal when the address is missing", () => {
  getAddress.mockReturnValue(undefined);
  getWalletType.mockReturnValue("ADENA");
  const store = openUnstakeForm();

  expect(unstakePositions).not.toHaveBeenCalled();
  expect(store.get(CommonState.openedTransactionModal)).toBe(false);
  expect(screen.getByRole("button", { name: "Confirm" })).toBeVisible();
});
