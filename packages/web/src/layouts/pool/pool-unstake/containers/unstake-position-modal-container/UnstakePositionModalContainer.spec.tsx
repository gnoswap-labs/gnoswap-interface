import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { type PropsWithChildren, useState } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DexEvent } from "@repositories/common";
import { showTransactionApprovalModal } from "@utils/transaction-utils";

import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";
import UnstakePositionContainer from "../unstake-position-container/UnstakePositionContainer";

const getPositionData = jest.fn();
const unstakePositions = jest.fn();
const getWalletType = jest.fn();
const enqueueEvent = jest.fn();
const push = jest.fn();
const getMessage = jest.fn((_event: string, _status: string, data: object, txHash?: string) => ({ ...data, txHash }));

const pooledTokenInfos = [
  { token: { symbol: "A", path: "a" }, displayAmount: "<0.01" },
  { token: { symbol: "B", path: "b" }, displayAmount: "1.123456" },
];
const getPooledTokenInfos = jest.fn(() => pooledTokenInfos);

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "caller" }, walletClient: { getWalletType } }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions }, poolRepository: { getPools: async () => [] } }),
}));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, string> }) => (
    <span>{[i18nKey, values?.currentPercent, values?.swapFeePercent].join(" ").trim()}</span>
  ),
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
  default: () => ({ asPath: "/pool/example/unstake", push, getPositionId: () => "42", getPoolPath: () => "pool" }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: getPooledTokenInfos(),
    unclaimedRewards: [],
  }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: () => getPositionData() }));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetUnstakingFee: () => ({}),
}));

function Providers({ children }: PropsWithChildren) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Provider>
        <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
      </Provider>
    </QueryClientProvider>
  );
}

function UnstakePage() {
  const { openModal } = useUnstakePositionModal({
    positions: [],
    selectedIds: [],
    refetchPositions: jest.fn(),
  });
  return <button onClick={openModal}>Unstake</button>;
}

function openUnstakeForm() {
  render(
    <Providers>
      <UnstakePage />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" }));
}

function closeResultAndExpectToStay() {
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "UnstakePosition:confStakeModal.title" })).not.toBeInTheDocument();
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

it.each([
  [ERROR_VALUE.TRANSACTION_REJECTED.status, "Modal:confirm.general.rejected.title", 0],
  [ERROR_VALUE.TRANSACTION_FAILED.status, "Modal:confirm.general.failed.title", 1],
  [5000, "Modal:confirm.general.failed.title", 0],
] as const)("shows the unstake result for Adena code %i", async (code, title, eventCount) => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code });
  openUnstakeForm();

  expect(await screen.findByText(title)).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(eventCount);
  closeResultAndExpectToStay();
});

it("passes the formatted amounts through to pending and rejected unstake messages", async () => {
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

it("shows the unstake error when the repository throws", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  const error = new Error("Wallet unavailable");
  unstakePositions.mockRejectedValueOnce(error);
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(enqueueEvent).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(getMessage).not.toHaveBeenCalledWith(DexEvent.UNSTAKE, "pending", expect.anything());
  expect(unstakePositions).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});

it("waits for the URL position before opening unstake confirmation", () => {
  const position = {
    id: 42,
    lpTokenId: "42",
    poolPath: "pool",
    pool: { tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" },
    liquidity: 100n,
    staked: true,
  };
  const page = () => (
    <>
      <UnstakePositionContainer />
      <ModalContainer />
    </>
  );
  getPositionData.mockReturnValue({ loading: true, positions: [] });
  const { rerender } = render(page(), { wrapper: Providers });
  const button = screen.getByRole("button");
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName("UnstakePosition:btn.selectPosi");

  getPositionData.mockReturnValue({ loading: false, positions: [{ ...position, id: 7 }] });
  rerender(page());
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(screen.queryByRole("button", { name: "UnstakePosition:confStakeModal.title" })).toBeNull();

  getPositionData.mockReturnValue({ loading: true, positions: [position] });
  rerender(page());
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName("UnstakePosition:btn.selectPosi");

  getPositionData.mockReturnValue({ loading: false, positions: [position] });
  rerender(page());
  expect(button).toBeEnabled();
  expect(button).toHaveAccessibleName("UnstakePosition:title");
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" })).toBeVisible();
});

it("shows empty total and fee APRs for an empty unstake", () => {
  render(<UnstakePositionModal positions={[]} close={jest.fn()} onSubmit={jest.fn()} />, { wrapper: Providers });
  expect(screen.getByText("confStakeModal.warning.content - -")).toBeVisible();
});
