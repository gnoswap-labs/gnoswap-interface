import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { type PropsWithChildren, useState } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useRemovePositionModal } from "@hooks/pool/ui/use-remove-position-modal";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DexEvent } from "@repositories/common";
import { showTransactionApprovalModal } from "@utils/transaction-utils";

import RemovePositionModal from "../../components/remove-position-modal/RemovePositionModal";
import RemoveLiquidityContainer from "../remove-liquidity-container/RemoveLiquidityContainer";

const getPositionData = jest.fn();
const removeLiquidity = jest.fn();
const getWalletType = jest.fn();
const enqueueEvent = jest.fn();
const push = jest.fn();
const getMessage = jest.fn((_event: string, _status: string, data: object, txHash?: string) => ({ ...data, txHash }));

const pooledTokenInfos = [
  { token: { symbol: "GNOT", path: GNOT_TOKEN.path }, displayAmount: "<0.01" },
  { token: { symbol: "B", path: "b" }, displayAmount: "1.123456" },
];
const getPooledTokenInfos = jest.fn(() => pooledTokenInfos);

const position = {
  id: 42,
  lpTokenId: "42",
  poolPath: "pool",
  pool: { tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" },
  liquidity: 100n,
  staked: false,
};

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: { address: "caller" }, walletClient: { getWalletType } }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { removeLiquidity } }),
}));
jest.mock("@hooks/common/use-snackbar", () => ({ useSnackbar: () => ({ clear: jest.fn() }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({ useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, string> }) => (
    <span>{[i18nKey, values?.percent].join(" ").trim()}</span>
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
  default: () => ({ asPath: "/pool/example/remove", push, getPositionId: () => "42", getPoolPath: () => "pool" }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: getPooledTokenInfos(),
    unclaimedFees: [],
  }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: () => getPositionData() }));
jest.mock("@hooks/pool/data/use-pool-data", () => ({ usePoolData: () => ({ pools: [], isFetchedPools: true }) }));
jest.mock("@query/positions/use-get-staked-positions-infinite", () => ({
  useGetStakedPositionsInfinite: () => ({ positions: [], data: { pages: [] }, isInitialLoading: false }),
}));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetWithdrawalFee: () => ({}),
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

function RemovePage() {
  const { openModal } = useRemovePositionModal({
    poolPath: "pool",
    selectedIds: [42],
  });
  return <button onClick={openModal}>Remove</button>;
}

function openRemovalForm() {
  render(
    <Providers>
      <RemovePage />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" }));
}

function closeResultAndExpectToStay() {
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "RemovePosition:confRemoveModal.title" })).not.toBeInTheDocument();
}

beforeEach(() => {
  jest.clearAllMocks();
  getPositionData.mockReturnValue({ loading: false, isPositionDataAvailable: true, positions: [position] });
});
afterEach(() => jest.restoreAllMocks());

it.each([
  [ERROR_VALUE.TRANSACTION_REJECTED.status, "Modal:confirm.general.rejected.title", 0],
  [ERROR_VALUE.TRANSACTION_FAILED.status, "Modal:confirm.general.failed.title", 1],
  [5000, "Modal:confirm.general.failed.title", 0],
] as const)("shows the removal result for Adena code %i", async (code, title, eventCount) => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code });
  openRemovalForm();

  expect(await screen.findByText(title)).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(eventCount);
  closeResultAndExpectToStay();
});

it("preserves formatted amounts and shows the received wugnot symbol in the pending removal message", async () => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  expect(getMessage).toHaveBeenCalledWith(
    DexEvent.REMOVE,
    "pending",
    expect.objectContaining({ tokenASymbol: WUGNOT_TOKEN.symbol, tokenAAmount: "<0.01" }),
  );
});

it.each([
  ["hash", "Modal:confirm.general.submitted.title"],
  [undefined, "Modal:confirm.general.failed.title"],
] as const)("navigates to the pool detail after closing a successful removal with hash %s", async (hash, title) => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash } });
  openRemovalForm();

  expect(await screen.findByText(title, {}, { timeout: 2000 })).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(1);
  expect(enqueueEvent).toHaveBeenCalledWith(expect.objectContaining({ txHash: hash }));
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

it("shows the remove error when the repository throws", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  const error = new Error("Wallet unavailable");
  removeLiquidity.mockRejectedValueOnce(error);
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(enqueueEvent).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(getMessage).not.toHaveBeenCalledWith(DexEvent.REMOVE, "pending", expect.anything());
  expect(removeLiquidity).not.toHaveBeenCalled();
  closeResultAndExpectToStay();
});

it("waits for the URL position before opening remove confirmation", () => {
  const page = () => (
    <>
      <RemoveLiquidityContainer />
      <ModalContainer />
    </>
  );
  getPositionData.mockReturnValue({ loading: true, positions: [] });
  const { rerender } = render(page(), { wrapper: Providers });
  const button = screen.getByRole("button");
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName("RemovePosition:btn.selectPosi");

  getPositionData.mockReturnValue({ loading: false, isPositionDataAvailable: true, positions: [{ ...position, id: 7 }] });
  rerender(page());
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(screen.queryByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeNull();

  getPositionData.mockReturnValue({ loading: true, positions: [position] });
  rerender(page());
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName("RemovePosition:btn.selectPosi");

  getPositionData.mockReturnValue({ loading: false, isPositionDataAvailable: true, positions: [position] });
  rerender(page());
  expect(button).toBeEnabled();
  expect(button).toHaveAccessibleName("RemovePosition:title");
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeVisible();
});

it("shows an empty fee APR for an empty removal", () => {
  render(<RemovePositionModal selectedPositions={[]} disabled close={jest.fn()} onSubmit={jest.fn()} />, {
    wrapper: Providers,
  });
  expect(screen.getByText("confRemoveModal.warning.content -")).toBeVisible();
});
