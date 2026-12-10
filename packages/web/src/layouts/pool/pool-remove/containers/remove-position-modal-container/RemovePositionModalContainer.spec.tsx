import {
  Providers,
  push,
  getWalletType,
  getMessage,
  enqueueEvent,
  closeResult,
  closeResultAndExpectToStay,
  requestApproval,
  resetTxFlowMocks,
} from "@test/tx-flow";
import { fireEvent, render, screen } from "@testing-library/react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useRemovePositionModal } from "@hooks/pool/ui/use-remove-position-modal";
import { DexEvent } from "@repositories/common";

import RemovePositionModal from "../../components/remove-position-modal/RemovePositionModal";
import RemoveLiquidityContainer from "../remove-liquidity-container/RemoveLiquidityContainer";
import RemovePositionModalContainer from "./RemovePositionModalContainer";

const getPositionData = jest.fn();
const removeLiquidity = jest.fn();
const mockModalProps = jest.fn();
const mockUpdatePools = jest.fn();
let mockPoolError = false;
let mockPoolPath = "pool";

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

jest.mock("@hooks/wallet/data/use-wallet", () => jest.requireActual("@test/tx-flow").walletMock(true));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { removeLiquidity } }),
}));
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n(["percent"]));
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ asPath: "/pool/example/remove", push, getPositionId: () => "42", getPoolPath: () => mockPoolPath }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@hooks/pool/data/use-positions-rewards", () => ({
  usePositionsRewards: () => ({
    pooledTokenInfos: getPooledTokenInfos(),
    unclaimedFees: [],
  }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: (options: unknown) => getPositionData(options) }));
jest.mock("@hooks/pool/data/use-pool-data", () => ({
  usePoolData: () => ({ pools: [], isFetchedPools: true, isError: mockPoolError, updatePools: mockUpdatePools }),
}));
jest.mock("../../components/remove-position-modal/RemovePositionModal", () => {
  const React = jest.requireActual("react");
  const Component = jest.requireActual("../../components/remove-position-modal/RemovePositionModal").default;
  return { __esModule: true, default: (props: object) => {
    mockModalProps(props);
    return React.createElement(Component, props);
  } };
});
jest.mock("@query/positions/use-get-staked-positions-infinite", () => ({
  useGetStakedPositionsInfinite: () => ({ positions: [], data: { pages: [] }, isInitialLoading: false }),
}));
jest.mock("@query/pools", () => ({
  ...jest.requireActual("@query/pools"),
  useGetWithdrawalFee: () => ({}),
}));

function RemovePage() {
  const { openModal } = useRemovePositionModal({
    poolPath: "pool",
    selectedIds: ["42"],
  });
  return <button onClick={openModal}>Remove</button>;
}

function renderRemovePage() {
  render(
    <Providers>
      <RemovePage />
      <ModalContainer />
    </Providers>,
  );
}

function confirmRemoval() {
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  fireEvent.click(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" }));
}

function openRemovalForm() {
  renderRemovePage();
  confirmRemoval();
}

beforeEach(() => {
  jest.clearAllMocks();
  resetTxFlowMocks();
  mockPoolError = false;
  mockPoolPath = "pool";
  getPositionData.mockReturnValue({ loading: false, isPositionDataAvailable: true, positions: [position] });
});
afterEach(() => jest.restoreAllMocks());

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

it("keeps the remove form until the social-wallet rejection is dismissed", async () => {
  removeLiquidity.mockImplementationOnce(requestApproval);
  openRemovalForm();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  const form = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title", hidden: true });
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
  expect(form).not.toBeInTheDocument();
});

it("returns to the pool after closing a successful remove", async () => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(1);
  expect(enqueueEvent).toHaveBeenCalledWith(expect.objectContaining({ txHash: "hash" }));
  closeResult();
  expect(push).toHaveBeenCalledWith("/pool/example");
});

it.each([
  ["hash", 1],
  [undefined, 0],
])(
  "shows a failed removal and tracks it only with a hash when the wallet returns 4001 with hash %s",
  async (hash, tracked) => {
    removeLiquidity.mockResolvedValueOnce({ code: 4001, data: { hash } });
    openRemovalForm();
    expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
    expect(enqueueEvent).toHaveBeenCalledTimes(tracked);
  },
);

it("closes the form without navigating when remove returns no hash", async () => {
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: {} });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
  expect(enqueueEvent).not.toHaveBeenCalled();
});

it("shows the remove error when the repository throws", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  const error = new Error("Wallet unavailable");
  removeLiquidity.mockRejectedValueOnce(error);
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(enqueueEvent).not.toHaveBeenCalled();
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
});

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  removeLiquidity.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openRemovalForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(getMessage).not.toHaveBeenCalledWith(DexEvent.REMOVE, "pending", expect.anything());
  expect(removeLiquidity).not.toHaveBeenCalled();
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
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

  getPositionData.mockReturnValue({ loading: false, isPositionDataAvailable: true, positions: [{ ...position, id: 7, lpTokenId: "7" }] });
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

it("distinguishes a pending scan from failure and retries with a fresh confirmation scope", () => {
  let firstScope: number | undefined;
  getPositionData.mockImplementation(options => {
    firstScope ??= options.queryScope;
    return options.queryScope === firstScope
      ? { loading: false, isError: true, positions: [], isPositionDataAvailable: false }
      : { loading: true, isError: false, positions: [], isPositionDataAvailable: false };
  });
  const modal = () => <RemovePositionModalContainer poolPath="pool" selectedIds={["42"]} openedAddress="caller"
    openedChainId={undefined as unknown as string} openedPositionId="42" />;
  mockPoolError = true;
  const { rerender } = render(modal(), { wrapper: Providers });
  const submit = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  expect(submit).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(mockUpdatePools).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toBeVisible();
  expect(submit).toBeDisabled();
  expect(getPositionData.mock.calls.at(-1)?.[0].queryScope).not.toBe(firstScope);

  getPositionData.mockReturnValue({ loading: false, isError: false, isPositionDataAvailable: true, positions: [position] });
  rerender(modal());
  expect(submit).toBeEnabled();
});

it("does not let stale retry or submit callbacks bypass scope invalidation", () => {
  getPositionData.mockReturnValue({ loading: false, isError: true, isPositionDataAvailable: false, positions: [] });
  const modal = () => <RemovePositionModalContainer poolPath="pool" selectedIds={["42"]} openedAddress="caller"
    openedChainId={undefined as unknown as string} openedPositionId="42" />;
  const { rerender, unmount } = render(modal(), { wrapper: Providers });
  const staleRetry = mockModalProps.mock.lastCall[0].onRetry;
  mockPoolPath = "other";
  rerender(modal());
  staleRetry();
  mockPoolPath = "pool";
  getPositionData.mockReturnValue({ loading: false, isError: false, isPositionDataAvailable: true, positions: [position] });
  rerender(modal());
  expect(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Pool:chart.retry" })).not.toBeInTheDocument();
  expect(mockUpdatePools).not.toHaveBeenCalled();
  unmount();

  const fresh = render(modal(), { wrapper: Providers });
  const staleSubmit = mockModalProps.mock.lastCall[0].onSubmit;
  mockPoolPath = "other";
  fresh.rerender(modal());
  staleSubmit({ rpcProvider: null });
  expect(removeLiquidity).not.toHaveBeenCalled();
  fresh.unmount();
  staleSubmit({ rpcProvider: null });
  expect(removeLiquidity).not.toHaveBeenCalled();
});

it("keeps submission blocked when a retried scan no longer contains the selected position", () => {
  getPositionData.mockReturnValue({ loading: false, isError: true, isPositionDataAvailable: false, positions: [] });
  const modal = () => <RemovePositionModalContainer poolPath="pool" selectedIds={["42"]} openedAddress="caller"
    openedChainId={undefined as unknown as string} openedPositionId="42" />;
  const { rerender } = render(modal(), { wrapper: Providers });
  getPositionData.mockReturnValue({ loading: true, isError: false, isPositionDataAvailable: false, positions: [] });
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  getPositionData.mockReturnValue({ loading: false, isError: false, isPositionDataAvailable: true, positions: [] });
  rerender(modal());
  expect(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeDisabled();
  getPositionData.mockReturnValue({ loading: false, isError: false, isPositionDataAvailable: true, positions: [position] });
  rerender(modal());
  expect(screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" })).toBeDisabled();
});

it("sends one wallet request for immediate repeated confirms and allows a retry after rejection", async () => {
  removeLiquidity.mockImplementationOnce(requestApproval).mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  renderRemovePage();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(removeLiquidity).toHaveBeenCalledTimes(1);

  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
  expect(removeLiquidity).toHaveBeenCalledTimes(1);

  confirmRemoval();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(removeLiquidity).toHaveBeenCalledTimes(2);
});

it("releases the in-flight guard when the repository throws", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  removeLiquidity.mockRejectedValueOnce(new Error("Wallet unavailable")).mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  renderRemovePage();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  const confirm = screen.getByRole("button", { name: "RemovePosition:confRemoveModal.title" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(removeLiquidity).toHaveBeenCalledTimes(1);

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("RemovePosition:confRemoveModal.title", false);
  confirmRemoval();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(removeLiquidity).toHaveBeenCalledTimes(2);
});
