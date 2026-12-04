import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TokenModel } from "@models/token/token-model";
import { PositionRewardsResponse } from "@repositories/position/response";
import { DEVICE_TYPE } from "@styles/media";
import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { WalletState } from "@states/index";

import WalletBalanceContainer from "./WalletBalanceContainer";

const getPositionRewardsByAddress = jest.fn();
const getPositionSummaryByAddress = jest.fn();
const claimAll = jest.fn();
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
const rewards: PositionRewardsResponse = {
  claimed: { swapFee: [], internalReward: [], externalReward: [] },
  claimable: {
    swapFee: [{ tokenPath: token.path, amount: "7000000", usdValue: "7" }],
    internalReward: [],
    externalReward: [],
  },
  totalUsd: {
    claimed: { swapFee: "3", internalReward: "0", externalReward: "0", total: "3" },
    claimable: { swapFee: "7", internalReward: "0", externalReward: "0", total: "7" },
  },
  positionsWithSwapFee: ["1201"],
  positionsWithStakingReward: [],
};
const summary = { stakedUsd: "120", unstakedUsd: "30", stakedCount: 1201, unstakedCount: 2 };

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));
jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  GNS_TOKEN_PATH: "gno.land/r/gnoswap/gns.GNS",
  XGNS_TOKEN_PATH: "gno.land/r/gnoswap/gov/xgns.xGNS",
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { getPositionRewardsByAddress, getPositionSummaryByAddress },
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
jest.mock("@hooks/pool/data/use-position", () => ({ usePosition: () => ({ claimAll }) }));
jest.mock("@query/positions", () => ({
  useGetPositionRewards: jest.requireActual("@query/positions/use-get-position-rewards").useGetPositionRewards,
  useGetPositionSummary: jest.requireActual("@query/positions/use-get-position-summary").useGetPositionSummary,
}));
jest.mock("@query/token", () => ({ useGetAllTokenPrices: () => priceQuery }));
jest.mock("@query/address", () => ({ useGetAvgBlockTime: () => ({ data: { AvgBlockTime: 2 } }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    broadcastSuccess: jest.fn(),
    broadcastError: jest.fn(),
    broadcastRejected: jest.fn(),
    broadcastLoading: jest.fn(),
  }),
}));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-prevent-scroll", () => ({ usePreventScroll: jest.fn() }));
jest.mock("@hooks/common/use-transaction-confirm-modal", () => ({
  useTransactionConfirmModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/common/use-transaction-event-store", () => ({
  useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }),
}));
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
      balances: [],
      publicKeyType: "",
      publicKeyValue: "",
      accountNumber: 0,
      sequence: 0,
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
    getPositionRewardsByAddress.mockReset();
    getPositionSummaryByAddress.mockReset();
    mockBalanceDetail.mockClear();
    claimAll.mockReset().mockResolvedValue(null);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("adds wallet, staked, unstaked and claimable balances from independent endpoints", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("values all wallet xGNS, including undelegated but uncollected tokens, without counting it as an asset", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    // The wallet still holds 34 xGNS even if only 25 remain delegated.
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "34000000" }];
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    prices[XGNS_TOKEN.path] = { pricesBefore: { latestPrice: 10 } };
    tokenData.tokens = [token, XGNS_TOKEN];
    tokenData.walletBalances[XGNS_TOKEN.path] = "34000000";
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$325"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$188");
    expect(detailRow("Wallet:overral.availBal.label")).toHaveTextContent("$100");
  });

  it("values xGNS without metadata or a separate xGNS price", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$307"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$170");
  });

  it("passes the exact decimal-shifted xGNS amount to the detail, even without a price", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "9007199254740993" }];
    renderBalance();
    await waitFor(() =>
      expect(mockBalanceDetail).toHaveBeenLastCalledWith(
        expect.objectContaining({ stakedXgnsAmount: "9007199254.740993", stakedGns: "-" }),
      ),
    );
  });

  it("leaves totals unavailable when nonzero xGNS has no GNS price", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    const { container, queryClient } = renderBalance();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container.querySelector(".amount")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7");
  });

  it("uses zero for an absent xGNS balance without requiring a GNS price", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: `${XGNS_TOKEN.path}.other`, amount: "25000000" }];
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("accepts a zero GNS price", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 0 } };
    const { container } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
    expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120");
  });

  it("waits for raw wallet balances without hiding available tokens or LP rewards", async () => {
    tokenData.rawGrc20Balances = undefined;
    tokenData.isLoadingGrc20Balances = true;
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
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
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, queryClient } = renderBalance();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container.querySelector(".amount")).toHaveTextContent("-");
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
  });

  it("waits for a missing GNS price when its query is loading", async () => {
    tokenData.rawGrc20Balances = [{ path: XGNS_TOKEN.path, amount: "25000000" }];
    priceQuery.isLoading = true;
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { rerenderBalance } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7"));
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".loading")).not.toBeNull();
    prices[GNS_TOKEN.path] = { pricesBefore: { latestPrice: 2 } };
    priceQuery.isLoading = false;
    rerenderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$170"));
  });

  it("keeps principal totals visible when the reward request fails, without showing a fake total", async () => {
    getPositionRewardsByAddress.mockRejectedValue(new Error("reward offline"));
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120"));
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("-"));
    expect(detailRow("Wallet:overral.claimableReward.label").querySelector(".value")).toHaveTextContent("-");
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
  });

  it("keeps rewards claimable when principal fails and passes the complete reward position IDs", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockRejectedValue(new Error("summary offline"));
    const { container } = renderBalance();
    const button = await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" });
    expect(button).toBeEnabled();
    expect(detailRow("Wallet:overral.claimableReward.label")).toHaveTextContent("$7");
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("-"));
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".value")).toHaveTextContent("-");
    fireEvent.click(button);
    expect(claimAll).toHaveBeenCalledWith({
      input: {
        swapFeeTokenPaths: [token.path],
        hasGnotStakingReward: false,
        positionsWithSwapFee: ["1201"],
        positionsWithStakingReward: [],
      },
    });
  });

  it("starts both requests together and does not let pending principal hide loaded rewards", async () => {
    let resolveSummary!: (value: typeof summary) => void;
    const promise = new Promise<typeof summary>(resolve => {
      resolveSummary = resolve;
    });
    getPositionSummaryByAddress.mockReturnValue(promise);
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    const { container } = renderBalance();
    const button = await screen.findByRole("button", { name: "Wallet:overral.claimAll.btn" });
    expect(button).toBeEnabled();
    expect(getPositionRewardsByAddress).toHaveBeenCalledTimes(1);
    expect(getPositionSummaryByAddress).toHaveBeenCalledTimes(1);
    expect(detailRow("Wallet:overral.stakedPosi.label").querySelector(".loading")).not.toBeNull();
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    await act(async () => {
      resolveSummary(summary);
    });
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
  });

  it("shows loaded principal while rewards are still pending and leaves the combined total loading", async () => {
    let resolve!: (value: PositionRewardsResponse) => void;
    const promise = new Promise<PositionRewardsResponse>(resolveReward => {
      resolve = resolveReward;
    });
    getPositionRewardsByAddress.mockReturnValue(promise);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container } = renderBalance();
    await waitFor(() => expect(detailRow("Wallet:overral.stakedPosi.label")).toHaveTextContent("$120"));
    expect(detailRow("Wallet:overral.claimableReward.label").querySelector(".loading")).not.toBeNull();
    expect(container.querySelector(".loading-wrapper")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).not.toBeInTheDocument();
    await act(async () => {
      resolve(rewards);
    });
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));
  });

  it("keeps cached balances visible throughout reconnect and background refresh", async () => {
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, queryClient, rerenderBalance } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));

    getPositionRewardsByAddress.mockReturnValue(new Promise(() => {}));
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
    getPositionRewardsByAddress.mockResolvedValue(rewards);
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
    getPositionRewardsByAddress.mockResolvedValue(rewards);
    getPositionSummaryByAddress.mockResolvedValue(summary);
    const { container, rerenderBalance } = renderBalance();
    await waitFor(() => expect(container.querySelector(".amount")).toHaveTextContent("$257"));

    getPositionRewardsByAddress.mockReturnValue(new Promise(() => {}));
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
