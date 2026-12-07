import {
  Providers,
  push,
  getWalletType,
  getMessage,
  enqueueEvent,
  closeResult,
  closeResultAndExpectToStay,
  requestApproval,
} from "@test/tx-flow";
import { fireEvent, render, screen } from "@testing-library/react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import { DexEvent } from "@repositories/common";

import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";
import UnstakePositionContainer from "../unstake-position-container/UnstakePositionContainer";

const getPositionData = jest.fn();
const unstakePositions = jest.fn();

const pooledTokenInfos = [
  { token: { symbol: "A", path: "a" }, displayAmount: "<0.01" },
  { token: { symbol: "B", path: "b" }, displayAmount: "1.123456" },
];
const getPooledTokenInfos = jest.fn(() => pooledTokenInfos);

jest.mock("@hooks/wallet/data/use-wallet", () => jest.requireActual("@test/tx-flow").walletMock());
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions }, poolRepository: { getPools: async () => [] } }),
}));
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n(["currentPercent", "swapFeePercent"]));
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ asPath: "/pool/example/unstake", push, getPositionId: () => "42", getPoolPath: () => "pool" }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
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

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

it("passes the formatted amounts through to pending and rejected unstake messages", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  const expected = expect.objectContaining({ tokenAAmount: "<0.01", tokenBAmount: "1.123456" });
  expect(getMessage).toHaveBeenCalledWith(DexEvent.UNSTAKE, "pending", expected);
  expect(getMessage).toHaveBeenCalledWith(DexEvent.UNSTAKE, "error", expected);
});

it("returns to the pool after closing a successful unstake", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(1);
  expect(enqueueEvent).toHaveBeenCalledWith(expect.objectContaining({ txHash: "hash" }));
  closeResult();
  expect(push).toHaveBeenCalledWith("/pool/example");
});

it("stays on the page when unstake returns no hash", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: {} });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(enqueueEvent).toHaveBeenCalledTimes(1);
  expect(enqueueEvent).toHaveBeenCalledWith(expect.objectContaining({ txHash: undefined }));
  closeResult();
  expect(push).not.toHaveBeenCalled();
});

it("shows the unstake result after the user rejects social-wallet approval", async () => {
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  unstakePositions.mockImplementationOnce(requestApproval);
  openUnstakeForm();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
});

it("shows the unstake error when the repository throws", async () => {
  jest.spyOn(console, "error").mockReturnValue(undefined);
  const error = new Error("Wallet unavailable");
  unstakePositions.mockRejectedValueOnce(error);
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(enqueueEvent).not.toHaveBeenCalled();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
});

it("shows an error before contacting the wallet when pooled token info is empty", async () => {
  getPooledTokenInfos.mockReturnValueOnce([]);
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: { hash: "hash" } });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(getMessage).not.toHaveBeenCalledWith(DexEvent.UNSTAKE, "pending", expect.anything());
  expect(unstakePositions).not.toHaveBeenCalled();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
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
