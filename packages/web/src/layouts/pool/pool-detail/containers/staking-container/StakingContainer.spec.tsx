import { fireEvent, render, screen } from "@testing-library/react";

import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import StakingContainer from "./StakingContainer";

const staked = { id: 1, poolPath: "pool", staked: true, stakedAt: "2024-01-01", pool: initialPool } as PoolPositionModel;
const mockRefetch = jest.fn().mockResolvedValue(undefined);
let mockPositionData = {
  positions: [] as PoolPositionModel[],
  rawPositions: [staked],
  loading: false,
  isError: false,
  isPoolMissing: false,
  hasPositionData: true,
  refetch: mockRefetch,
};

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/pool/data/use-position-data", () => ({ usePositionData: () => mockPositionData }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ movePageWithPoolPath: jest.fn() }),
}));
jest.mock("@hooks/pool/ui/use-pool-detail-route", () => ({
  usePoolDetailRoute: () => ({ poolPath: "pool", address: "owner" }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, isSwitchNetwork: false, account: { address: "owner" } }),
}));
jest.mock("@query/pools", () => ({
  useGetPoolDetailByPath: () => ({ data: null }),
  useGetPoolStakingListByPoolPath: () => ({ data: [] }),
  useGetPoolStakingSummaryByPoolPath: () => ({ data: null, isInitialLoading: false }),
}));
jest.mock("@components/common/video-guide-trigger/VideoGuideTrigger", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/staking/staking-content/StakingContent", () => ({
  __esModule: true,
  default: ({ stakedPosition }: { stakedPosition: PoolPositionModel[] }) => <div>Staking inventory: {stakedPosition.length}</div>,
}));

beforeEach(() => {
  mockRefetch.mockClear();
  mockPositionData = {
    positions: [],
    rawPositions: [staked],
    loading: false,
    isError: false,
    isPoolMissing: false,
    hasPositionData: true,
    refetch: mockRefetch,
  };
});

it.each(["transient error", "missing pool"])("keeps unstaking available and retries an unavailable detail: %s", failure => {
  mockPositionData.isError = failure === "transient error";
  mockPositionData.isPoolMissing = failure === "missing pool";
  const view = () => (
    <GnoswapThemeProvider>
      <StakingContainer hasPoolStaking={false} onOpenVideoGuide={jest.fn()} />
    </GnoswapThemeProvider>
  );
  const rendered = render(view());

  expect(screen.getByRole("button", { name: "Pool:staking.btn.unstake" })).toBeEnabled();
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByText(/Staking inventory:/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
  expect(mockRefetch).toHaveBeenCalledWith(true);

  mockPositionData = { ...mockPositionData, positions: [staked], isError: false, isPoolMissing: false };
  rendered.rerender(view());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText("Staking inventory: 1")).toBeVisible();
  expect(screen.getByRole("button", { name: "Pool:staking.btn.unstake" })).toBeEnabled();
});

it("retains cached staking positions while offering a retry after a background failure", () => {
  mockPositionData = { ...mockPositionData, positions: [staked], isError: true };
  render(
    <GnoswapThemeProvider>
      <StakingContainer hasPoolStaking={false} onOpenVideoGuide={jest.fn()} />
    </GnoswapThemeProvider>,
  );

  expect(screen.getByText("Staking inventory: 1")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.getByRole("button", { name: "Pool:staking.btn.unstake" })).toBeEnabled();
});
