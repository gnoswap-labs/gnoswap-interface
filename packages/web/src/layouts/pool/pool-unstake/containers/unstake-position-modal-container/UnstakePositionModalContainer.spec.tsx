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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import { initialDetailPool } from "@models/pool/pool-detail-model";
import type { PoolPositionModel } from "@models/position/pool-position-model";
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

const ownedPosition: PoolPositionModel = {
  id: 42,
  lpTokenId: "42",
  owner: "caller",
  poolPath: "pool",
  staked: true,
  rewards: [],
  pool: { ...initialDetailPool, tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN },
  feeTier: "FEE_3000",
  tickLower: -60,
  tickUpper: 60,
  liquidity: 100n,
  tokenABalance: "1",
  tokenBBalance: "1",
  positionUsdValue: "2",
  unclaimedFeeAAmount: "0",
  unclaimedFeeBAmount: "0",
  apr: "0",
  stakedAt: "",
  claimedRewards: [],
  closed: false,
  totalClaimedUsd: "0",
  usdValue: 2,
  tokenUri: "",
  totalDailyRewardsUsd: "0",
  stakedUsdValue: "2",
};

let mockWalletAddress = "caller";
const mockWalletListeners = new Set<() => void>();
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => {
    // Subscribes the mounted modal so a wallet change re-renders it like the real hook.
    jest.requireActual("react").useSyncExternalStore(
      (listener: () => void) => {
        mockWalletListeners.add(listener);
        return () => mockWalletListeners.delete(listener);
      },
      () => mockWalletAddress,
    );
    return { ...jest.requireActual("@test/tx-flow").walletMock().useWallet(), account: { address: mockWalletAddress } };
  },
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions }, poolRepository: { getPools: async () => [] } }),
}));
jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n(["currentPercent", "swapFeePercent"]));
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

function UnstakePage({ positions = [ownedPosition] }: { positions?: PoolPositionModel[] }) {
  const { openModal } = useUnstakePositionModal({
    positions,
    selectedIds: positions.map(position => position.id),
    refetchPositions: jest.fn(),
  });
  return <button onClick={openModal}>Unstake</button>;
}

function renderUnstakePage(positions?: PoolPositionModel[]) {
  render(
    <Providers>
      <UnstakePage positions={positions} />
      <ModalContainer />
    </Providers>,
  );
}

function confirmUnstake() {
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" }));
}

function openUnstakeForm(positions?: PoolPositionModel[]) {
  renderUnstakePage(positions);
  confirmUnstake();
}

function changeWallet(address: string) {
  act(() => {
    mockWalletAddress = address;
    mockWalletListeners.forEach(listener => listener());
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetTxFlowMocks();
  unstakePositions.mockReset();
  mockWalletAddress = "caller";
});
afterEach(() => jest.restoreAllMocks());

it("passes the formatted amounts through to the pending unstake message", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  openUnstakeForm();

  const expected = expect.objectContaining({ tokenAAmount: "<0.01", tokenBAmount: "1.123456" });
  await waitFor(() => expect(getMessage).toHaveBeenCalledWith(DexEvent.UNSTAKE, "pending", expected));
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

it("closes the form without navigating when unstake returns no hash", async () => {
  getWalletType.mockReturnValue("ADENA");
  unstakePositions.mockResolvedValue({ code: 0, data: {} });
  openUnstakeForm();

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
  expect(enqueueEvent).not.toHaveBeenCalled();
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

it("sends one wallet request for immediate repeated confirms and allows a retry after rejection", async () => {
  unstakePositions.mockImplementationOnce(requestApproval).mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  renderUnstakePage();
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(unstakePositions).toHaveBeenCalledTimes(1);
  expect(unstakePositions).toHaveBeenCalledWith({ positions: [ownedPosition], caller: "caller" });

  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
  expect(unstakePositions).toHaveBeenCalledTimes(1);

  confirmUnstake();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(unstakePositions).toHaveBeenCalledTimes(2);
});

it("releases the in-flight guard when the repository throws", async () => {
  getWalletType.mockReturnValue("SOCIAL_WALLET");
  jest.spyOn(console, "error").mockReturnValue(undefined);
  unstakePositions.mockRejectedValueOnce(new Error("Wallet unavailable")).mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  renderUnstakePage();
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(unstakePositions).toHaveBeenCalledTimes(1);

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
  confirmUnstake();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(unstakePositions).toHaveBeenCalledTimes(2);
});

it("does not submit selected positions owned by another wallet", async () => {
  openUnstakeForm([ownedPosition, { ...ownedPosition, id: 43, lpTokenId: "43", owner: "another-wallet" }]);

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(unstakePositions).not.toHaveBeenCalled();
  closeResultAndExpectToStay("UnstakePosition:confStakeModal.title", false);
});

it("does not submit stale positions after the wallet changes while the form is open", async () => {
  renderUnstakePage();
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  changeWallet("another-wallet");
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" }));

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(unstakePositions).not.toHaveBeenCalled();
});

it("does not contact the wallet for an empty selection", async () => {
  openUnstakeForm([]);

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(unstakePositions).not.toHaveBeenCalled();
});
