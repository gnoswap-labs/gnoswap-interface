import { fireEvent, render, screen } from "@testing-library/react";

import { LaunchpadPoolModel } from "@models/launchpad";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import LaunchpadParticipate from "./LaunchpadParticipate";

const DEPOSIT = "Launchpad:common.button.deposit";
const SELECT_POOL = "Launchpad:common.button.selectPool";
const DEPOSIT_AMOUNT = "100";

const mockHandler = {
  gnsAmountInput: { amount: "100", changeAmount: jest.fn() },
  depositButtonText: "Launchpad:common.button.deposit",
  openConnectWallet: jest.fn(),
  isSwitchNetwork: false,
  switchNetwork: jest.fn(),
  isAvailableDeposit: true,
  isDepositAllowed: true,
  showConditionTooltip: jest.fn(),
  hideConditionTooltip: jest.fn(),
};

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey?: string }) => i18nKey ?? null,
}));
jest.mock("@hooks/launchpad/data/use-launchpad-handler", () => ({
  useLaunchpadHandler: () => mockHandler,
}));
jest.mock("@components/common/token-amount-input/TokenAmountInput", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@components/common/launchpad-tooltip/deposit-conditions-tooltip/DepositConditionsTooltip", () => ({
  __esModule: true,
  default: () => null,
}));
// The modal's own content is irrelevant here; it only needs to show which pool it confirms and submit it.
jest.mock("@components/common/launchpad-modal/launchpad-deposit-modal/LaunchpadDepositModal", () => ({
  __esModule: true,
  default: ({
    poolInfo,
    depositAmount,
    onSubmit,
    setIsOpen,
  }: {
    poolInfo: LaunchpadPoolModel;
    depositAmount: string;
    onSubmit: (projectPoolID: string, depositAmount: string) => void;
    setIsOpen: (isOpen: boolean) => void;
  }) => (
    <div role="dialog" aria-label="deposit confirmation">
      <span>{`confirming ${poolInfo.projectPoolID}`}</span>
      <button onClick={() => onSubmit(poolInfo.projectPoolID, depositAmount)}>submit</button>
      <button onClick={() => setIsOpen(false)}>close</button>
    </div>
  ),
}));

const depositGNS = jest.fn();
const refetch = jest.fn().mockResolvedValue(undefined);

function makePool(id: number, overrides: Partial<LaunchpadPoolModel> = {}): LaunchpadPoolModel {
  return {
    id,
    projectPoolID: `gno.land/r/demo/alpha:${id}`,
    status: "ONGOING",
    poolTier: "TIER_30",
    allocation: 1_000_000_000,
    participant: 1,
    depositAmount: 0,
    distributedAmount: 0,
    apr: 10,
    createTime: "2020-01-01T00:00:00Z",
    createBlockHeight: 1,
    startTime: "2020-01-01T00:00:00Z",
    startBlockHeight: 1,
    endTime: "2099-01-01T00:00:00Z",
    endBlockHeight: 2,
    claimableThreshold: 86_400,
    ...overrides,
  };
}

function page(poolInfo?: LaunchpadPoolModel) {
  return (
    <GnoswapThemeProvider>
      <LaunchpadParticipate
        poolInfo={poolInfo}
        rewardInfo={{} as never}
        status="ONGOING"
        projectPath="gno.land/r/demo/alpha:100"
        isLoading={false}
        isWalletConnected={true}
        depositGNS={depositGNS}
        refetch={refetch}
      />
    </GnoswapThemeProvider>
  );
}

function clickDeposit() {
  fireEvent.click(screen.getByRole("button", { name: DEPOSIT }));
}

function queryDialog() {
  return screen.queryByRole("dialog", { name: "deposit confirmation" });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("deposit confirmation", () => {
  it("stays open across a refresh that leaves the selected pool unchanged", () => {
    const view = render(page(makePool(1)));

    clickDeposit();
    expect(screen.getByText("confirming gno.land/r/demo/alpha:1")).toBeInTheDocument();

    view.rerender(page(makePool(1, { participant: 2, depositAmount: 500 })));

    expect(screen.getByText("confirming gno.land/r/demo/alpha:1")).toBeInTheDocument();
  });

  it("submits the confirmed pool with the entered amount", () => {
    render(page(makePool(1)));

    clickDeposit();
    fireEvent.click(screen.getByRole("button", { name: "submit" }));

    expect(depositGNS).toHaveBeenCalledWith("gno.land/r/demo/alpha:1", DEPOSIT_AMOUNT);
  });

  it("does not reopen when the pool returns after a refresh briefly dropped it", () => {
    const view = render(page(makePool(1)));

    clickDeposit();
    expect(queryDialog()).toBeInTheDocument();

    view.rerender(page(undefined));
    expect(queryDialog()).not.toBeInTheDocument();

    view.rerender(page(makePool(1)));
    expect(queryDialog()).not.toBeInTheDocument();
    expect(depositGNS).not.toHaveBeenCalled();

    clickDeposit();
    expect(screen.getByText("confirming gno.land/r/demo/alpha:1")).toBeInTheDocument();
  });

  it("does not reopen when the pool stops being depositable and becomes depositable again", () => {
    const view = render(page(makePool(1)));

    clickDeposit();
    expect(queryDialog()).toBeInTheDocument();

    view.rerender(page(makePool(1, { status: "ENDED" })));
    expect(queryDialog()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: SELECT_POOL })).toBeInTheDocument();

    view.rerender(page(makePool(1)));
    expect(queryDialog()).not.toBeInTheDocument();

    clickDeposit();
    expect(queryDialog()).toBeInTheDocument();
  });

  it("does not reopen for a pool without allocation once its allocation is restored", () => {
    const view = render(page(makePool(1)));

    clickDeposit();
    view.rerender(page(makePool(1, { allocation: 0 })));
    expect(queryDialog()).not.toBeInTheDocument();

    view.rerender(page(makePool(1)));
    expect(queryDialog()).not.toBeInTheDocument();
  });

  it("does not carry a confirmation over to another pool or back to the original one", () => {
    const view = render(page(makePool(1)));

    clickDeposit();
    view.rerender(page(makePool(2)));
    expect(queryDialog()).not.toBeInTheDocument();

    view.rerender(page(makePool(1)));
    expect(queryDialog()).not.toBeInTheDocument();
  });
});
