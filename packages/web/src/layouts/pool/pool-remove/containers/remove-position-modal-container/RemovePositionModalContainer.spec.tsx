import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";

import { ERROR_VALUE } from "@common/errors/adena";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useRemovePositionModal } from "@hooks/pool/ui/use-remove-position-modal";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DexEvent } from "@repositories/common";
import { showTransactionApprovalModal } from "@utils/transaction-utils";

const removeLiquidity = jest.fn();
const getWalletType = jest.fn();
const push = jest.fn();
const getMessage = jest.fn((_event: string, _status: string, data: object, txHash?: string) => ({ ...data, txHash }));

const pooledTokenInfos = [
  { token: { symbol: "A", path: "a", decimals: 18 }, amount: "<0.01" },
  { token: { symbol: "B", path: "b", decimals: 6 }, amount: "1.123456" },
];
const getPooledTokenInfos = jest.fn(() => pooledTokenInfos);

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "caller" }, walletClient: { getWalletType } }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { removeLiquidity } }),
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
  default: () => ({ asPath: "/pool/example/remove", push }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: getPooledTokenInfos(),
  }),
}));
jest.mock("../../components/remove-position-modal/RemovePositionModal", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: () => void }) => <button onClick={onSubmit}>Confirm</button>,
}));

function RemovePage() {
  const { openModal } = useRemovePositionModal({
    positions: [],
    selectedIds: [],
    positionLiquidities: {},
    refetchPositions: jest.fn(),
  });
  return <button onClick={openModal}>Remove</button>;
}

function openRemovalForm() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Provider>
        <GnoswapThemeProvider>
          <RemovePage />
          <ModalContainer />
        </GnoswapThemeProvider>
      </Provider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
}

function closeResultAndExpectToStay() {
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
}

beforeEach(() => jest.clearAllMocks());

it.each([
  [ERROR_VALUE.TRANSACTION_REJECTED.status, "Modal:confirm.general.rejected.title"],
  [ERROR_VALUE.TRANSACTION_FAILED.status, "Modal:confirm.general.failed.title"],
])("shows the removal result for Adena code %i", async (code, title) => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code });
  openRemovalForm();

  expect(await screen.findByText(title)).toBeVisible();
  closeResultAndExpectToStay();
});

it("preserves formatted amounts in the pending removal message", async () => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  expect(getMessage).toHaveBeenCalledWith(
    DexEvent.REMOVE,
    "pending",
    expect.objectContaining({ tokenAAmount: "<0.01" }),
  );
});

it("navigates to the pool detail after closing a successful removal", async () => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.submitted.title", {}, { timeout: 2000 })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).toHaveBeenCalledWith("/pool/example");
});

it("shows the removal result after the user rejects social-wallet approval", async () => {
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  removeLiquidity.mockImplementationOnce(async () => {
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
  openRemovalForm();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  closeResultAndExpectToStay();
});

it.each(["rejected promise", "synchronous exception", "null result"])(
  "shows the remove error for a %s",
  async failure => {
    const error = new Error("Wallet unavailable");
    if (failure === "rejected promise") {
      removeLiquidity.mockRejectedValueOnce(error);
    } else if (failure === "null result") {
      removeLiquidity.mockResolvedValueOnce(null);
    } else {
      removeLiquidity.mockImplementationOnce(() => {
        throw error;
      });
    }

    getWalletType.mockReturnValue("SOCIAL_WALLET");
    openRemovalForm();

    expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
    closeResultAndExpectToStay();
  },
);

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(removeLiquidity).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});
