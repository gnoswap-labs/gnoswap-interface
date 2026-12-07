import {
  Providers,
  push,
  getMessage,
  closeResult,
  closeResultAndExpectToStay,
  requestApproval,
  resetTxFlowMocks,
} from "@test/tx-flow";
import { fireEvent, render, screen } from "@testing-library/react";

import { useStakePositionModal } from "@hooks/pool/ui/use-stake-position-modal";
import ModalContainer from "@containers/modal-container/ModalContainer";
import type { PoolPositionModel } from "@models/position/pool-position-model";

const position = {
  id: 1,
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
jest.mock("@hooks/common/use-custom-router", () => ({
  default: () => ({ getPoolPath: () => "pool", push }),
  __esModule: true,
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { stakePositions } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => jest.requireActual("@test/tx-flow").walletMock());
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: jest.fn(), removeReferrerFromLocalStorage: jest.fn() }),
}));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({}) }));
jest.mock("@hooks/common/use-transaction-event-store", () => jest.requireActual("@test/tx-flow").eventStore);
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@query/pools", () => ({ useGetPoolList: () => ({}), useRefetchGetPoolDetailByPath: () => ({}) }));

function StakePage({ positions }: { positions: PoolPositionModel[] }) {
  const { openModal } = useStakePositionModal({ positions, selectedIds: [position.id], refetchPositions: jest.fn() });
  return <button onClick={openModal}>Stake</button>;
}

function submitStake(positions = [position]) {
  render(
    <Providers>
      <StakePage positions={positions} />
      <ModalContainer />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Stake" }));
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" }));
}

beforeEach(() => {
  jest.clearAllMocks();
  resetTxFlowMocks();
});

it("shows the rejected result after social-wallet approval unmounts the form", async () => {
  stakePositions.mockImplementationOnce(requestApproval);
  submitStake();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(
    screen.queryByRole("button", { name: "StakePosition:confStakeModal.title", hidden: true }),
  ).not.toBeInTheDocument();
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  closeResult();
  expect(push).not.toHaveBeenCalled();
});

it("keeps the confirmation form after closing a rejected wallet response", async () => {
  stakePositions.mockResolvedValueOnce({ code: 4000 });
  submitStake();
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
