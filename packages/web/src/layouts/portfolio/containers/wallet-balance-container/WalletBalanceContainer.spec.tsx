import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";
import type {
  PortfolioRewardBucketModel,
  PortfolioRewardsModel,
  PortfolioRewardSectionType,
} from "@models/portfolio/portfolio-rewards-model";
import { QUERY_KEY } from "@query/query-keys";
import { DEVICE_TYPE } from "@styles/media";
import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { WalletState } from "@states/index";

import WalletBalanceContainer from "./WalletBalanceContainer";

const getRewardsByAddress = jest.fn();
const getPositionSummaryByAddress = jest.fn();
const claim = jest.fn();
const mockBalanceDetail = jest.fn();
const token: TokenModel = {
  path: "gno.land/r/demo/usdc",
  type: "GRC20",
  address: "",
  chainId: "gnoland1",
  name: "USDC",
  symbol: "USDC",
  displaySymbol: "USDC",
  decimals: 6,
  logoURI: "",
  createdAt: "",
  priceID: "USDC",
};
const tokenData = {
  walletBalances: { [token.path]: "100000000" } as Record<string, string | null>,
  rawGrc20Balances: [] as { path: string; amount: string }[] | undefined,
  isLoadingGrc20Balances: false,
  tokens: [token],
  loadingBalance: false,
  isLoadingBalanceData: false,
  hasBalanceData: true,
  hasTokenPriceData: true,
  updateBalances: jest.fn(),
};
const prices: Record<string, { pricesBefore: { latestPrice: number } }> = {
  [token.path]: { pricesBefore: { latestPrice: 1 } },
};
const priceQuery = { data: prices, isLoading: false };
const wallet = {
  connected: true,
  isSwitchNetwork: false,
  loadingConnect: "done",
  account: { address: "g1address" },
  currentChainId: "gnoland1",
  availNetwork: true,
  walletType: { type: "ADENA", socialType: null },
};
const sectionTypes = ["SWAP_FEES", "POSITION_STAKING_REWARDS", "GNS_DELEGATION_REWARDS", "LAUNCHPAD_REWARDS"] as const;
const rewardBucket = (
  usdValue: string | null,
  usdCoverage: PortfolioRewardBucketModel["usdCoverage"],
  claimTargetIds: string[] = [],
): PortfolioRewardBucketModel => ({
  usdValue,
  usdCoverage,
  sections: sectionTypes.map(section =>
    section === "SWAP_FEES"
      ? {
          section,
          usdValue,
          usdCoverage,
          tokens: [{ tokenPath: token.path, amount: "7000000", decimals: 6, usdValue, usdCoverage, claimTargetIds }],
        }
      : { section, usdValue: "0", usdCoverage: "COMPLETE", tokens: [] },
  ),
});
const feeTarget = { id: "LP_FEE:position=1201", type: "LP_FEE" as const, positionId: "1201", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };
const rewards: PortfolioRewardsModel = {
  claimed: rewardBucket("3", "UNKNOWN"),
  claimable: rewardBucket("7", "COMPLETE", [feeTarget.id]),
  claimTargets: [feeTarget],
};
const forSection = (model: PortfolioRewardsModel, type: PortfolioRewardSectionType): PortfolioRewardsModel => {
  const scope = (bucket: PortfolioRewardBucketModel): PortfolioRewardBucketModel => {
    const section = bucket.sections.find(section => section.section === type)!;
    return { usdValue: section.usdValue, usdCoverage: section.usdCoverage, sections: [section] };
  };
  return {
    claimable: scope(model.claimable),
    claimed: scope(model.claimed),
    claimTargets: type === "SWAP_FEES" ? model.claimTargets : [],
  };
};
const feeQueryKey = () => [
  QUERY_KEY.portfolioRewards,
  wallet.currentChainId,
  wallet.account.address,
  "SWAP_FEES",
  "",
  wallet.availNetwork,
];
const summary = { stakedUsd: "120", unstakedUsd: "30", stakedCount: 1201, unstakedCount: 2 };

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  GNS_TOKEN_PATH: "gno.land/r/gnoswap/gns.GNS",
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/gov/xgns.xGNS",
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    portfolioRepository: {
      getRewardsBySection: async (address: string, section: PortfolioRewardSectionType) =>
        forSection(await getRewardsByAddress(address, section), section),
    },
    positionRepository: { getPositionSummaryByAddress },
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => wallet,
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: wallet.account.address }) }));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: DEVICE_TYPE.WEB, width: 1200, handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => tokenData }));
jest.mock("@hooks/portfolio/data/use-portfolio-claim", () => ({
  usePortfolioClaim: () => ({
    claim,
    isClaiming: false,
    refreshingTargetIds: new Set(),
  }),
}));
jest.mock("@query/positions", () => ({
  useGetPositionSummary: jest.requireActual("@query/positions/use-get-position-summary").useGetPositionSummary,
}));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => priceQuery }));
jest.mock("@query/address", () => ({ useGetAvgBlockTime: () => ({ data: { AvgBlockTime: 2 } }) }));
jest.mock("@hooks/common/use-prevent-scroll", () => ({ usePreventScroll: jest.fn() }));
jest.mock("@hooks/wallet/data/useSendAsset", () => ({
  __esModule: true,
  default: () => ({ isConfirm: false, setIsConfirm: jest.fn(), onSubmit: jest.fn() }),
}));
jest.mock("@components/wallet/asset-receive-modal/AssetReceiveModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../components/asset-send-modal/AssetSendModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/header/wallet-connector-button/wallet-connector-menu/WalletConnectorMenu", () => ({
  SocialWalletNotificationTooltip: () => null,
}));
jest.mock("../../components/wallet-balance/wallet-balance-detail/WalletBalanceDetail", () => {
  const Actual = jest.requireActual(
    "../../components/wallet-balance/wallet-balance-detail/WalletBalanceDetail",
  ).default;
  return {
    __esModule: true,
    default: (props: React.ComponentProps<typeof Actual>) => {
      mockBalanceDetail(props.balanceDetailInfo);
      return <Actual {...props} />;
    },
  };
});
jest.mock(
  "../../components/wallet-balance/wallet-balance-detail/sateked-positions-tooltip/StakedPositinosTooltipContent",
  () => ({ __esModule: true, default: () => null }),
);
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (value: TokenModel) => value }),
}));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const renderBalance = () => {
  const store = createStore();
  const syncAccount = () =>
    store.set(WalletState.account, {
      status: "ACTIVE",
      address: wallet.account.address,
      chainId: wallet.currentChainId,
      publicKeyType: "",
      publicKeyValue: "",
      accountNumber: "0",
      sequence: "0",
      email: "",
    });
  syncAccount();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchInterval: false, cacheTime: 0 } },
  });
  const view = () => (
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <GnoswapThemeProvider>
          <WalletBalanceContainer />
        </GnoswapThemeProvider>
      </JotaiProvider>
    </QueryClientProvider>
  );
  const rendered = render(view());
  return {
    ...rendered,
    queryClient,
    rerenderBalance: () => {
      syncAccount();
      rendered.rerender(view());
    },
  };
};

const detailRow = (label: string) => screen.getByText(label).closest(".wallet-detail-left-side")!;

describe("WalletBalanceContainer independent principal and reward requests", () => {
  beforeEach(() => {
    wallet.account.address = "g1address";
    wallet.currentChainId = "gnoland1";
    wallet.loadingConnect = "done";
    tokenData.walletBalances = { [token.path]: "100000000" };
    tokenData.tokens = [token];
    delete prices[GNS_TOKEN.path];
    tokenData.rawGrc20Balances = [];
    tokenData.isLoadingGrc20Balances = false;
    delete prices[XGNS_TOKEN.path];
    tokenData.hasBalanceData = true;
    tokenData.hasTokenPriceData = true;
    tokenData.loadingBalance = false;
    tokenData.isLoadingBalanceData = false;
    priceQuery.isLoading = false;
    getRewardsByAddress.mockReset();
    getPositionSummaryByAddress.mockReset();
    mockBalanceDetail.mockClear();
    claim.mockReset().mockResolvedValue({ status: "success" });
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("offers a preselected GNOT/GNS position after confirming that the wallet has no positions", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue({ stakedUsd: "0", unstakedUsd: "0", stakedCount: 0, unstakedCount: 0 });
    renderBalance();

    expect(screen.queryByText("Wallet:gotoEarnAdd")).not.toBeInTheDocument();
    const link = await screen.findByRole("link", { name: "common:clickHere" });
    const url = new URL(link.getAttribute("href")!, "https://gnoswap.io");
    expect(url.pathname).toBe("/earn/add");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tokenA: "ugnot",
      tokenB: GNS_TOKEN.path,
      fee_tier: "3000",
    });
  });

  it.each([
    { stakedCount: 1, unstakedCount: 0 },
    { stakedCount: 0, unstakedCount: 1 },
    null,
  ])("does not show the first-position prompt for an existing or unknown position state: %j", async counts => {
    getRewardsByAddress.mockResolvedValue(rewards);
    if (counts) {
      getPositionSummaryByAddress.mockResolvedValue({ ...summary, ...counts });
    } else {
      getPositionSummaryByAddress.mockRejectedValue(new Error("Position summary unavailable"));
    }
    const { queryClient } = renderBalance();

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByText("Wallet:gotoEarnAdd")).not.toBeInTheDocument();
  });

  it("adds wallet, staked, unstaked and claimable balances from independent endpoints", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("values all wallet xGNS, including undelegated but uncollected tokens, without counting it as an asset", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    // The wallet still holds 34 xGNS even if only 25 remain delegated.
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "34000000" }];
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 10 } };
    tokenData.tokens = [token, XGNS_TOKEN];
    tokenData.walletBalances[XGNS_TOKEN.path] = "34000000";
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$597"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$460");
    expect(detailRow("Wallet:overral.availBal.label")).toHaveTextContent("$100");
  });

  it("values xGNS without token metadata or a GNS quote", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$307"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$170");
  });

  it("passes the exact decimal-shifted xGNS amount to the detail, even without a price", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "9007199254740993" }];
    renderBalance();
    await waitFor(() =>
      expect(mockBalanceDetail).toHaveBeenLastCalledWith(
        expect.objectContaining({ stakedXgnsAmount: "9007199254.740993", stakedGns: "-" }),
      ),
    );
  });

  it.each([undefined, NaN, Infinity, -1])("leaves totals unavailable for invalid xGNS price %s", async price => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    if (price !== undefined) prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: price } };
    const { container, queryClient } = renderBalance();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container.querySelector(".amount")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7");
  });

  it("uses zero for an absent xGNS balance without requiring a quote", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: `${XGNS_TOKEN.path}.other`, amount: "25000000" }];
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("accepts a zero xGNS price", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 0 } };
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("waits for raw wallet balances without hiding available tokens or LP rewards", async () => {
    tokenData.rawGrc20Balances = undefined;
    tokenData.isLoadingGrc20Balances = true;
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    const { container, rerenderBalance } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7"));
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".loading")).not.toBeNull();
    expect(detailRow("Wallet:overral.availBal.label")).toHaveTextContent("$100");
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    tokenData.isLoadingGrc20Balances = false;
    rerenderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$307"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$170");
  });

  it("keeps principal unknown when raw wallet balances fail to load", async () => {
    tokenData.rawGrc20Balances = undefined;
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, queryClient } = renderBalance();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container.querySelector(".amount")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
  });

  it("waits for a missing xGNS price when its query is loading", async () => {
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    priceQuery.isLoading = true;
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { rerenderBalance } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7"));
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".loading")).not.toBeNull();
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    priceQuery.isLoading = false;
    rerenderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$170"));
  });

  it("adds large wallet, LP, xGNS and reward balances without rounding individual terms", async () => {
    tokenData.walletBalances = { [token.path]: "9007199254740993010000" };
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "1000000" }];
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 0.05 } };
    getRewardsByAddress.mockResolvedValue({
      ...rewards,
      claimable: rewardBucket("0.02", "COMPLETE", [feeTarget.id]),
    });
    getPositionSummaryByAddress.mockResolvedValue({ ...summary, stakedUsd: "0.03", unstakedUsd: "0" });
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$9,007,199,254,740,993.11"));
    expect(detailRow("Wallet:overral.availBal.label")).toHaveTextContent("$9,007,199,254,740,993.01");
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$0.08");
  });

  it("shows the principal total when one reward section fails without adding the other sections", async () => {
    getRewardsByAddress.mockImplementation((_address, section) =>
      section === "LAUNCHPAD_REWARDS" ? Promise.reject(new Error("reward offline")) : Promise.resolve(rewards),
    );
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120"));
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$250"));
    expect(detailRow("Wallet:overral.claimableReward.label").querySelector(".value")).toHaveTextContent("-");
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });

  it("keeps rewards claimable when principal fails and claims every API target with its known USD", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockRejectedValue(new Error("summary offline"));
    const { container } = renderBalance();
    const button = await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" });
    expect(button).toBeEnabled();
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7");
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("-"));
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
    fireEvent.click(button);
    expect(claim).toHaveBeenCalledWith([feeTarget], { usdValue: "7", claimAll: true });
  });

  it("warns on Claim All after a transaction limit and keeps it available to retry", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    claim.mockResolvedValue({ status: "limit" });
    renderBalance();
    fireEvent.click(await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" }));

    const warned = await screen.findByRole("button", {
      name: "Wallet:overral.claimAll.limitIcon Wallet:overral.claimAll.btn",
    });
    expect(warned).toBeEnabled();
  });

  it("forgets the limit after rewards are confirmed empty, even if rewards later reappear", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    claim.mockResolvedValue({ status: "limit" });
    const { queryClient } = renderBalance();
    fireEvent.click(await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" }));
    await screen.findByRole("img", { name: "Wallet:overral.claimAll.limitIcon" });

    const key = feeQueryKey();
    const empty = { ...rewards, claimable: rewardBucket("0", "COMPLETE"), claimTargets: [] };
    act(() => {
      queryClient.setQueryData(key, forSection(empty, "SWAP_FEES"));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeNull());
    act(() => {
      queryClient.setQueryData(key, forSection(rewards, "SWAP_FEES"));
    });
    expect(await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
    expect(screen.queryByRole("img", { name: "Wallet:overral.claimAll.limitIcon" })).toBeNull();
  });

  it("preserves the fallback when an empty cached result is loading or its refresh fails", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    claim.mockResolvedValue({ status: "limit" });
    const { queryClient } = renderBalance();
    fireEvent.click(await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" }));
    await screen.findByRole("img", { name: "Wallet:overral.claimAll.limitIcon" });

    let rejectRefresh!: (reason: Error) => void;
    const refresh = new Promise<PortfolioRewardsModel>((_, reject) => {
      rejectRefresh = reject;
    });
    getRewardsByAddress.mockImplementation((_address, section) =>
      section === "SWAP_FEES" ? refresh : Promise.resolve(rewards),
    );
    const key = feeQueryKey();
    const empty = { ...rewards, claimable: rewardBucket("0", "COMPLETE"), claimTargets: [] };
    act(() => {
      void queryClient.invalidateQueries({ queryKey: key });
      queryClient.setQueryData(key, forSection(empty, "SWAP_FEES"));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /Wallet:overral.claimAll.btn/ })).toBeNull());
    act(() => {
      queryClient.setQueryData(key, forSection(rewards, "SWAP_FEES"));
    });
    await screen.findByRole("img", { name: "Wallet:overral.claimAll.limitIcon" });

    act(() => {
      queryClient.setQueryData(key, forSection(empty, "SWAP_FEES"));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /Wallet:overral.claimAll.btn/ })).toBeNull());
    await act(async () => rejectRefresh(new Error("offline")));
    await waitFor(() => expect(queryClient.getQueryState(key)?.status).toBe("error"));
    act(() => {
      queryClient.setQueryData(key, forSection(rewards, "SWAP_FEES"));
    });
    expect(await screen.findByRole("img", { name: "Wallet:overral.claimAll.limitIcon" })).toBeInTheDocument();
  });

  it("adds only the valued part of partially priced rewards to the total", async () => {
    getRewardsByAddress.mockResolvedValue({ ...rewards, claimable: rewardBucket("5.5", "PARTIAL", [feeTarget.id]) });
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$255.5"));
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$5.5");
  });

  it("shows the principal total and leaves claimable USD unknown when no claimable reward has a price", async () => {
    getRewardsByAddress.mockResolvedValue({ ...rewards, claimable: rewardBucket(null, "NONE", [feeTarget.id]) });
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, queryClient } = renderBalance();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container.querySelector(".amount")).toHaveTextContent("$250");
    expect(detailRow("Wallet:overral.claimableReward.label").querySelector(".value")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.totalClaimed.label")).toHaveTextContent("$3");
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
  });

  it("passes the exact claimable USD amount to the portfolio claim handler", async () => {
    getRewardsByAddress.mockResolvedValue({
      ...rewards,
      claimable: rewardBucket("7.004999999999999999", "COMPLETE", [feeTarget.id]),
    });
    getPositionSummaryByAddress.mockResolvedValue(summary);
    renderBalance();

    fireEvent.click(await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" }));
    expect(claim).toHaveBeenCalledWith([feeTarget], { usdValue: "7.004999999999999999", claimAll: true });
  });

  it("allows a claim to be retried after rejection", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    claim.mockRejectedValueOnce(new Error("rejected"));
    renderBalance();

    const button = await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" });
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(claim).toHaveBeenCalledTimes(2);
  });

  it("starts both requests together and does not let pending principal hide loaded rewards", async () => {
    let resolveSummary!: (value: typeof summary) => void;
    const promise = new Promise<typeof summary>(resolve => {
      resolveSummary = resolve;
    });
    getPositionSummaryByAddress.mockReturnValue(promise);
    getRewardsByAddress.mockResolvedValue(rewards);
    const { container } = renderBalance();
    const button = await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" });
    expect(button).toBeEnabled();
    expect(getRewardsByAddress).toHaveBeenCalledTimes(4);
    expect(getPositionSummaryByAddress).toHaveBeenCalledTimes(1);
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".loading")).not.toBeNull();
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    await act(async () => {
      resolveSummary(summary);
    });
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
  });

  it("shows the principal total while rewards are pending and adds them once loaded", async () => {
    let resolve!: (value: PortfolioRewardsModel) => void;
    const promise = new Promise<PortfolioRewardsModel>(resolveReward => {
      resolve = resolveReward;
    });
    getRewardsByAddress.mockReturnValue(promise);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120"));
    expect(detailRow("Wallet:overral.claimableReward.label").querySelector(".loading")).not.toBeNull();
    expect(container.querySelector(".amount")).toHaveTextContent("$250");
    expect(container.querySelector(".loading-wrapper")).toBeNull();
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
    await act(async () => {
      resolve(rewards);
    });
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
  });

  it("keeps the fetched section inspectable without claiming or displaying partial aggregates", async () => {
    getRewardsByAddress.mockImplementation((_address, section) =>
      section === "SWAP_FEES" ? Promise.resolve(rewards) : new Promise(() => {}),
    );
    getPositionSummaryByAddress.mockResolvedValue(summary);
    renderBalance();

    const claimable = detailRow("Wallet:overral.claimableReward.label");
    await waitFor(() => expect(claimable.querySelector(".has-tooltip")).toHaveTextContent("-"));
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });

  it("keeps cached balances visible throughout reconnect and background refresh", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, queryClient, rerenderBalance } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));

    getRewardsByAddress.mockReturnValue(new Promise(() => {}));
    getPositionSummaryByAddress.mockReturnValue(new Promise(() => {}));
    tokenData.loadingBalance = true;
    tokenData.isLoadingBalanceData = true;
    priceQuery.isLoading = true;
    wallet.loadingConnect = "loading";
    await act(async () => {
      void queryClient.invalidateQueries();
      rerenderBalance();
    });

    expect(container.querySelector(".amount")).toHaveTextContent("$257");
    expect(container.querySelector(".loading-wrapper")).toBeNull();
    expect(detailRow("Wallet:overral.availBal.label")).toHaveTextContent("$100");
    expect(detailRow("Wallet:overral.availBal.label").querySelector(".loading")).toBeNull();
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7");
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
  });

  it("keeps unavailable wallet data loading without hiding loaded principal or rewards", async () => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.walletBalances = { [token.path]: null };
    tokenData.hasBalanceData = false;
    tokenData.isLoadingBalanceData = true;
    const { container } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120"));
    expect(detailRow("Wallet:overral.availBal.label").querySelector(".loading")).not.toBeNull();
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
  });

  it.each(["address", "chain"])("does not reuse totals when the wallet %s changes", async identity => {
    getRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, rerenderBalance } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));

    getRewardsByAddress.mockReturnValue(new Promise(() => {}));
    getPositionSummaryByAddress.mockReturnValue(new Promise(() => {}));
    if (identity === "address") {
      wallet.account.address = "g1new";
    } else {
      wallet.currentChainId = "other-chain";
    }
    tokenData.walletBalances = { [token.path]: null };
    tokenData.hasBalanceData = false;
    tokenData.isLoadingBalanceData = true;
    rerenderBalance();

    expect(container.querySelector(".amount")).not.toHaveTextContent("$257");
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    expect(detailRow("Wallet:overral.availBal.label")).not.toHaveTextContent("$100");
    expect(detailRow("Wallet:overral.stakedPosi.label")).not.toHaveTextContent("$120");
    expect(detailRow("Wallet:overral.claimableReward.label")).not.toHaveTextContent("$7");
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });
});
