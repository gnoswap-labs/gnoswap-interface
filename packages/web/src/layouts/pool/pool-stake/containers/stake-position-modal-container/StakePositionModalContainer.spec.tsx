import {
  Providers,
  push,
  getMessage,
  closeResult,
  closeResultAndExpectToStay,
  requestApproval,
  resetTxFlowMocks,
} from "@test/tx-flow";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";

import { useStakePositionModal } from "@hooks/pool/ui/use-stake-position-modal";
import ModalContainer from "@containers/modal-container/ModalContainer";
import type { PoolPositionModel } from "@models/position/pool-position-model";
import { confirmedPositionRemovalsKey } from "@utils/position-removal-cache";

const position = {
  id: 1,
  lpTokenId: "1",
  owner: "caller",
  poolPath: "pool",
  staked: false,
  closed: false,
  tokenABalance: "1234.567",
  tokenBBalance: "0.001",
  positionUsdValue: "100",
  pool: {
    tokenA: { path: "alpha", symbol: "ALPHA", decimals: 2 },
    tokenB: { path: "beta", symbol: "BETA", decimals: 6 },
  },
} as PoolPositionModel;

jest.mock("@hooks/common/use-snackbar", () => jest.requireActual("@test/tx-flow").snackbar);
jest.mock("@hooks/common/use-gnoscan-url", () => jest.requireActual("@test/tx-flow").gnoscan);
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock(
  "@containers/transaction-approval-modal-container/TransactionApprovalModalContainer",
  () => jest.requireActual("@test/tx-flow").approvalModal,
);
jest.mock("@hooks/common/use-message", () => jest.requireActual("@test/tx-flow").message);

const stakePositions = jest.fn();
const getPositionById = jest.fn();
let mockWalletAddress: string;
let mockChainId: string;
jest.mock("@hooks/common/use-custom-router", () => ({
  default: () => ({ getPoolPath: () => "pool", push }),
  __esModule: true,
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { stakePositions, getPositionById } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    ...jest.requireActual("@test/tx-flow").walletMock().useWallet(),
    account: { address: mockWalletAddress },
    currentChainId: mockChainId,
  }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: jest.fn(), removeReferrerFromLocalStorage: jest.fn() }),
}));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({}) }));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@query/pools", () => ({ useGetPoolList: () => ({}), useRefetchGetPoolDetailByPath: () => ({}) }));

const onDeselect = jest.fn();

function StakePage({ positions }: { positions: PoolPositionModel[] }) {
  const { openModal } = useStakePositionModal({
    positions,
    selectedIds: positions.map(item => item.lpTokenId),
    refetchPositions: jest.fn(),
    onDeselect,
  });
  return <button onClick={openModal}>Stake</button>;
}

function MarkRemoval() {
  const client = useQueryClient();
  return <button onClick={() => client.setQueryData(confirmedPositionRemovalsKey("chain", "caller"), [
    { txHash: "tx", lpTokenId: "1", poolPath: "pool", liquidity: "1", indexedAt: null },
  ])}>Mark removal</button>;
}

function submitStake(positions = [position]) {
  const view = render(
    <Providers>
      <StakePage positions={positions} />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Stake" }));
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" }));
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetTxFlowMocks();
  mockWalletAddress = "caller";
  mockChainId = "chain";
  getPositionById.mockResolvedValue(position);
});

it("keeps the stake form after closing a social-wallet rejection", async () => {
  stakePositions.mockImplementationOnce(requestApproval);
  submitStake();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  closeResultAndExpectToStay("StakePosition:confStakeModal.title", true);
});

it("navigates after closing the successful result", async () => {
  stakePositions.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitStake();
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(getMessage).toHaveBeenCalledTimes(1);
  expect(getMessage).toHaveBeenCalledWith(
    "STAKE",
    "success",
    { tokenASymbol: "ALPHA", tokenBSymbol: "BETA", tokenAAmount: "1,234.56", tokenBAmount: "<0.01" },
    "hash",
  );
  expect(push).not.toHaveBeenCalled();
  closeResult();
  expect(push).toHaveBeenCalledWith("/earn/pool?poolPath=pool");
});

it("restores the form after closing a repository error", async () => {
  stakePositions.mockRejectedValueOnce(new Error("Wallet unavailable"));
  submitStake();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  closeResultAndExpectToStay("StakePosition:confStakeModal.title", true);
});

it("shows the default error without staking when token info is missing", async () => {
  submitStake([]);
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(stakePositions).not.toHaveBeenCalled();
  closeResultAndExpectToStay("StakePosition:confStakeModal.title", true);
});

it.each([
  { staked: true },
  { closed: true },
  { owner: "another-wallet" },
  { poolPath: "another-pool" },
])("refuses to stake a position that changed after selection: %o", async changes => {
  const valid = { ...position, lpTokenId: "2" };
  getPositionById.mockResolvedValueOnce(valid).mockResolvedValueOnce({ ...position, ...changes });
  submitStake([valid, position]);
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(stakePositions).not.toHaveBeenCalled();
  expect(onDeselect).toHaveBeenCalledWith([position.lpTokenId]);
});

it("does not stake if a selected position cannot be refreshed", async () => {
  getPositionById.mockRejectedValueOnce(new Error("network"));
  submitStake();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(stakePositions).not.toHaveBeenCalled();
  expect(onDeselect).not.toHaveBeenCalled();
});

it("deselects a missing position without submitting the remaining selection", async () => {
  getPositionById.mockResolvedValueOnce(position).mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } });
  submitStake([position, { ...position, lpTokenId: "2" }]);
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(onDeselect).toHaveBeenCalledWith(["2"]);
  expect(stakePositions).not.toHaveBeenCalled();
});

it.each(["account", "chain"])("does not submit after the %s changes during validation", async field => {
  const { promise, resolve } = Promise.withResolvers<PoolPositionModel>();
  getPositionById.mockReturnValueOnce(promise);
  const { rerender } = submitStake();
  if (field === "account") mockWalletAddress = "another-wallet";
  else mockChainId = "another-chain";
  rerender(
    <Providers>
      <StakePage positions={[position]} />
      <ModalContainer />
    </Providers>,
  );
  await act(async () => resolve(position));
  expect(stakePositions).not.toHaveBeenCalled();
});

it("does not issue duplicate submissions while validation is pending", async () => {
  const { promise, resolve } = Promise.withResolvers<PoolPositionModel>();
  getPositionById.mockReturnValueOnce(promise);
  stakePositions.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitStake();
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" }));
  expect(getPositionById).toHaveBeenCalledTimes(1);
  await act(async () => resolve(position));
  expect(stakePositions).toHaveBeenCalledTimes(1);
});

it("submits the original LP token ID without numeric rounding", async () => {
  const largePosition = { ...position, id: Number("9007199254740993"), lpTokenId: "9007199254740993" };
  getPositionById.mockResolvedValueOnce(largePosition);
  stakePositions.mockResolvedValueOnce({ code: 0, data: { hash: "hash" } });
  submitStake([largePosition]);
  expect(await screen.findByText("Modal:confirm.general.submitted.title")).toBeVisible();
  expect(stakePositions).toHaveBeenCalledWith(expect.objectContaining({ lpTokenIds: ["9007199254740993"] }));
});

it("does not submit a position confirmed removed while validation was pending", async () => {
  const { promise, resolve } = Promise.withResolvers<PoolPositionModel>();
  getPositionById.mockReturnValueOnce(promise);
  render(
    <Providers>
      <MarkRemoval />
      <StakePage positions={[position]} />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Stake" }));
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" }));
  fireEvent.click(screen.getByRole("button", { name: "Mark removal" }));
  await act(async () => resolve(position));
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(stakePositions).not.toHaveBeenCalled();
});
