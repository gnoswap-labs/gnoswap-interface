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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { atom, useSetAtom } from "jotai";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import ModalContainer from "@containers/modal-container/ModalContainer";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useUnstakePositionModal } from "@hooks/pool/ui/use-unstake-position-modal";
import { initialDetailPool } from "@models/pool/pool-detail-model";
import { DexEvent } from "@repositories/common";

import UnstakePositionModal from "../../components/unstake-position-modal/UnstakePositionModal";
import UnstakePositionContainer from "../unstake-position-container/UnstakePositionContainer";

const getPositionData = jest.fn();
const unstakePositions = jest.fn();
const mockScopeAtom = atom({
  address: "caller",
  poolPath: "pool",
  chainId: "test",
  positionId: "42",
  connected: true,
});
let mockEligible = true;

const selectedPosition = {
  id: 42,
  lpTokenId: "42",
  poolPath: "pool",
  pool: { tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" },
  liquidity: 100n,
  staked: true,
  rewards: [],
  positionUsdValue: "0",
} as unknown as PoolPositionModel;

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

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => {
    const scope = jest.requireActual("jotai").useAtomValue(mockScopeAtom);
    return {
      ...jest.requireActual("@test/tx-flow").walletMock(scope.connected).useWallet(),
      connected: scope.connected,
      account: { address: scope.address },
      currentChainId: scope.chainId,
    };
  },
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { unstakePositions } }),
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
  default: () => {
    const scope = jest.requireActual("jotai").useAtomValue(mockScopeAtom);
    return {
      asPath: "/pool/example/unstake",
      push,
      getPositionId: () => scope.positionId,
      getPoolPath: () => scope.poolPath,
    };
  },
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
    canSelect: true,
    refetchPositions: jest.fn(),
    isSelectionEligible: () => mockEligible,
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


beforeEach(() => {
  jest.clearAllMocks();
  mockEligible = true;
  resetTxFlowMocks();
  unstakePositions.mockReset();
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

it.each([
  ["account", { address: "other" }],
  ["pool", { poolPath: "other-pool" }],
  ["chain", { chainId: "other-chain" }],
  ["position", { positionId: "7" }],
  ["connection", { connected: false }],
])("disables an open confirmation after its %s changes", (_scope, change) => {
  const ChangeScope = () => {
    const setScope = useSetAtom(mockScopeAtom);
    return <button onClick={() => setScope(previous => ({ ...previous, ...change }))}>Change scope</button>;
  };
  render(<><UnstakePage /><ModalContainer /><ChangeScope /></>, { wrapper: Providers });
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  expect(confirm).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Change scope" }));
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(unstakePositions).not.toHaveBeenCalled();
});

it("checks eligibility again when confirming an already open modal", () => {
  const page = () => <><UnstakePage /><ModalContainer /></>;
  render(page(), { wrapper: Providers });
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  mockEligible = false;
  fireEvent.click(confirm);
  expect(unstakePositions).not.toHaveBeenCalled();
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

  getPositionData.mockReturnValue({
    loading: false, isFetchedPosition: true, isPositionMembershipReady: true,
    rawPositions: [position, { ...position, id: 7, lpTokenId: "7" }],
    positions: [{ ...position, id: 7, lpTokenId: "7" }],
  });
  rerender(page());
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(screen.queryByRole("button", { name: "UnstakePosition:confStakeModal.title" })).toBeNull();

  getPositionData.mockReturnValue({ loading: true, positions: [position] });
  rerender(page());
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName("UnstakePosition:btn.selectPosi");

  getPositionData.mockReturnValue({
    loading: false, isFetchedPosition: true, isPositionMembershipReady: true,
    rawPositions: [position], positions: [position],
  });
  rerender(page());
  expect(button).toBeEnabled();
  expect(button).toHaveAccessibleName("UnstakePosition:title");
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" })).toBeVisible();
});

it("reactively disables confirmation when loaded positions become unavailable", () => {
  const page = () => <><UnstakePositionContainer /><ModalContainer /></>;
  const healthy = {
    loading: false, isError: false, isFetchedPosition: true, isPositionMembershipReady: true,
    rawPositions: [selectedPosition], positions: [selectedPosition], refetch: jest.fn(),
  };
  getPositionData.mockReturnValue(healthy);
  const { rerender } = render(page(), { wrapper: Providers });
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  expect(confirm).toBeEnabled();

  getPositionData.mockReturnValue({ ...healthy, isError: true });
  rerender(page());
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(unstakePositions).not.toHaveBeenCalled();

  getPositionData.mockReturnValue(healthy);
  rerender(page());
  expect(confirm).toBeEnabled();

  getPositionData.mockReturnValue({ ...healthy, positions: [] });
  rerender(page());
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(unstakePositions).not.toHaveBeenCalled();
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

it("does not submit stale positions after the wallet changes while the form is open", () => {
  const ChangeWallet = () => {
    const setScope = useSetAtom(mockScopeAtom);
    return <button onClick={() => setScope(previous => ({ ...previous, address: "another-wallet" }))}>Change wallet</button>;
  };
  render(<><UnstakePage /><ModalContainer /><ChangeWallet /></>, { wrapper: Providers });
  fireEvent.click(screen.getByRole("button", { name: "Unstake" }));
  fireEvent.click(screen.getByRole("button", { name: "Change wallet" }));
  const confirm = screen.getByRole("button", { name: "UnstakePosition:confStakeModal.title" });
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(unstakePositions).not.toHaveBeenCalled();
});

it("does not contact the wallet for an empty selection", async () => {
  openUnstakeForm([]);

  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(unstakePositions).not.toHaveBeenCalled();
});
