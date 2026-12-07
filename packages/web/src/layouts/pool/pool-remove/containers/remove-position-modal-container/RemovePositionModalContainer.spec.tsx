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

const getPositionData = jest.fn();
const removeLiquidity = jest.fn();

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
  default: () => ({ asPath: "/pool/example/remove", push, getPositionId: () => "42", getPoolPath: () => "pool" }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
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

beforeEach(() => {
  jest.clearAllMocks();
  resetTxFlowMocks();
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
