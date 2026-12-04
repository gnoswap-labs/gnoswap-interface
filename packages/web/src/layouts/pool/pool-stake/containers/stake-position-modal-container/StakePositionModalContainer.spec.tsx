import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";

import { useStakePositionModal } from "@hooks/pool/ui/use-stake-position-modal";
import ModalContainer from "@containers/modal-container/ModalContainer";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { showTransactionApprovalModal } from "@utils/transaction-utils";
import { ERROR_VALUE } from "@common/errors/adena";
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

const getMessage = jest.fn((_event: string, _status: string, _data: object, txHash?: string) => ({ txHash }));
const push = jest.fn();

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

const stakePositions = jest.fn();
jest.mock("@hooks/common/use-custom-router", () => ({
  default: () => ({ getPoolPath: () => "pool", push }),
  __esModule: true,
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { stakePositions } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: "caller" }, walletClient: { getWalletType: () => "SOCIAL_WALLET" } }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: "caller" }) }));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: jest.fn(), removeReferrerFromLocalStorage: jest.fn() }),
}));
jest.mock("@hooks/common/use-invalidate-queries", () => ({ useInvalidateQueries: () => ({}) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({}) }));
jest.mock("@query/pools", () => ({ useGetPoolList: () => ({}), useRefetchGetPoolDetailByPath: () => ({}) }));

function StakePage({ positions }: { positions: PoolPositionModel[] }) {
  const { openModal } = useStakePositionModal({ positions, selectedIds: [position.id], refetchPositions: jest.fn() });
  return <button onClick={openModal}>Stake</button>;
}

function submitStake(positions = [position]) {
  render(
    <Provider>
      <GnoswapThemeProvider>
        <StakePage positions={positions} />
        <ModalContainer />
      </GnoswapThemeProvider>
    </Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Stake" }));
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" }));
}

beforeEach(() => jest.clearAllMocks());

it("shows the rejected result after social-wallet approval unmounts the form", async () => {
  stakePositions.mockImplementationOnce(async () => {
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
  submitStake();
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  expect(
    screen.queryByRole("button", { name: "StakePosition:confStakeModal.title", hidden: true }),
  ).not.toBeInTheDocument();
  expect(await screen.findByText("Modal:confirm.general.rejected.title")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).not.toHaveBeenCalled();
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
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(push).toHaveBeenCalledWith("/earn/pool?poolPath=pool");
});

it("restores the form after closing a repository error", async () => {
  stakePositions.mockRejectedValueOnce(new Error("Wallet unavailable"));
  submitStake();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
  expect(screen.getByRole("button", { name: "StakePosition:confStakeModal.title" })).toBeVisible();
  expect(push).not.toHaveBeenCalled();
});

it("shows the default error when the repository returns null", async () => {
  stakePositions.mockResolvedValueOnce(null);
  submitStake();
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
});

it("shows the default error without staking when token info is missing", async () => {
  submitStake([]);
  expect(await screen.findByText("Modal:confirm.general.failed.title")).toBeVisible();
  expect(stakePositions).not.toHaveBeenCalled();
});
