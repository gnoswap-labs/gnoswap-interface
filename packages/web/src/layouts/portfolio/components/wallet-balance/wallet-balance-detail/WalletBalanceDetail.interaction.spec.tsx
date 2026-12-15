import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider } from "jotai";
import { useCallback, useState } from "react";

import { usePortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type { PortfolioRewardClaimTarget, PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";
import type { PositionModel } from "@models/position/position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import type { PositionSummaryResponse } from "@repositories/position/response";
import { DEVICE_TYPE } from "@styles/media";
import WalletBalanceDetail, { type WalletBalanceDetailProps } from "./WalletBalanceDetail";

const mockGetPositions = jest.fn();
let mockAddress = "wallet-a";
let mockChain = "chain-a";
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ positionRepository: { getPositionsByAddress: mockGetPositions } }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: mockAddress }, currentChainId: mockChain, availNetwork: true }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));
jest.mock("@components/common/missing-logo/MissingLogo", () => ({ __esModule: true, default: () => null }));
jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

const rows = (start: number, count = 1) =>
  Array.from(
    { length: count },
    (_, index) =>
      ({
        lpTokenId: `${start + index}`,
        staked: true,
        closed: false,
        stakedUsdValue: "12.5",
        stakedAt: "2026-01-01T00:00:00Z",
        tokenUri: "",
      } as PositionModel),
  );
const page = (positions = rows(1), totalCount = positions.length) => ({ positions, totalCount });
const deferred = () => {
  let resolve!: (value: { positions: PositionModel[]; totalCount: number }) => void;
  const promise = new Promise<{ positions: PositionModel[]; totalCount: number }>(done => {
    resolve = done;
  });
  return { promise, resolve };
};
const props: WalletBalanceDetailProps = {
  balanceDetailInfo: {
    availableBalance: "1",
    stakedBalance: "12.5",
    stakedGns: "0",
    unstakedLP: "0",
    claimableRewards: "0",
    totalClaimedRewards: "0",
    loadingBalance: false,
    loadingPositions: false,
    loadingRewards: false,
  },
  connected: true,
  isSwitchNetwork: false,
  claimAll: jest.fn(),
  claimControls: {
    isClaiming: false,
    isClaimingAll: false,
    claimingKey: null,
    limitExceeded: false,
    limitedKeys: new Set(),
    limitNotice: 0,
    refreshingTargetIds: new Set(),
    claimAll: jest.fn(),
    claim: jest.fn(),
  },
  breakpoint: DEVICE_TYPE.WEB,
  portfolioRewards: null,
  positionSummary: { stakedCount: 45 } as PositionSummaryResponse,
  tokens: [],
  tokenPrices: {},
};
const clients: QueryClient[] = [];
const renderDetail = (overrides: Partial<WalletBalanceDetailProps> = {}, triggerText = "$12.5") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 60_000 } } });
  clients.push(client);
  const surface = () => (
    <QueryClientProvider client={client}>
      <JotaiProvider>
        <GnoswapThemeProvider>
          <WalletBalanceDetail {...props} {...overrides} />
        </GnoswapThemeProvider>
      </JotaiProvider>
    </QueryClientProvider>
  );
  const view = render(surface());
  return { ...view, client, refresh: () => view.rerender(surface()), trigger: screen.getByText(triggerText) };
};

const subtotals = (tooltip: HTMLElement) =>
  Array.from(tooltip.querySelectorAll(".list .title"), element => element.textContent);

// JSDOM has no layout. Supply the measured Chromium reference/floating geometry
// so safePolygon receives meaningful native mouse coordinates during transfer.
const mockTooltipGeometry = () => {
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  const referenceRect: DOMRect = {
    x: 348,
    y: 276,
    width: 56,
    height: 39,
    top: 276,
    left: 348,
    right: 404,
    bottom: 315,
    toJSON: () => ({ x: 348, y: 276, width: 56, height: 39 }),
  };
  const floatingRect: DOMRect = {
    x: 226,
    y: 351,
    width: 300,
    height: 400,
    top: 351,
    left: 226,
    right: 526,
    bottom: 751,
    toJSON: () => ({ x: 226, y: 351, width: 300, height: 400 }),
  };
  jest.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1280);
  jest.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(900);
  jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute("role") === "tooltip" || this.getAttribute("role") === "region") {
      return floatingRect;
    }
    if (this.classList.contains("base-tooltip-wrapper") || this.classList.contains("value")) {
      return referenceRect;
    }
    return originalRect.call(this);
  });
  jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute("role") === "tooltip") return 300;
    return this.classList.contains("base-tooltip-wrapper") ? 56 : 0;
  });
  jest.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute("role") === "tooltip") return 400;
    return this.classList.contains("base-tooltip-wrapper") ? 39 : 0;
  });
};

// Exercise the real Tooltip and infinite-query consumer together, not visibility wiring mocks.
describe("staked amount tooltip first usable data", () => {
  beforeEach(() => {
    mockGetPositions.mockReset();
    mockAddress = "wallet-a";
    mockChain = "chain-a";
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    jest.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1000);
  });
  afterEach(() => {
    clients.splice(0).forEach(client => client.clear());
    jest.restoreAllMocks();
  });

  it("preloads LP positions, shows both sections together, and reopens cached rows immediately", async () => {
    const pending = deferred();
    mockGetPositions.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail({
      balanceDetailInfo: { ...props.balanceDetailInfo, stakedGns: "12.5", stakedXgnsAmount: "10" },
    });
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledTimes(1));
    await user.hover(view.trigger);
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(document.querySelector("svg[data-floating-ui-arrow]")).not.toBeInTheDocument();
    await act(async () => pending.resolve(page()));
    await screen.findByText("ID #1");
    expect(screen.getByRole("tooltip")).toHaveTextContent("xGNS");
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    await user.unhover(view.trigger);
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    await user.hover(view.trigger);
    expect(screen.getByText("ID #1")).toBeInTheDocument();
    expect(mockGetPositions).toHaveBeenCalledTimes(1);
  });

  it("shows the GNS and xGNS breakdown without requesting LP positions for a GNS-only balance", async () => {
    const user = userEvent.setup();
    const view = renderDetail({
      balanceDetailInfo: { ...props.balanceDetailInfo, stakedGns: "12.5", stakedXgnsAmount: "1234567.123456" },
      positionSummary: { stakedUsd: "0", unstakedUsd: "0", stakedCount: 0, unstakedCount: 0 },
    });
    await user.hover(view.trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Wallet:overral.stakedPosi.gnsLabel");
    expect(tooltip).toHaveTextContent("$12.5");
    expect(tooltip.querySelector(".coin-info")).toHaveTextContent("xGNS");
    expect(tooltip).toHaveTextContent("1,234,567.123456");
    expect(tooltip).toHaveTextContent("Wallet:overral.stakedPosi.lpLabel");
    expect(tooltip).toHaveTextContent("$0");
    expect(mockGetPositions).not.toHaveBeenCalled();
  });

  it("opens for an xGNS-only wallet balance that is absent from priced staked GNS", async () => {
    const user = userEvent.setup();
    const view = renderDetail({
      balanceDetailInfo: { ...props.balanceDetailInfo, stakedGns: "0", stakedXgnsAmount: "34" },
      positionSummary: { stakedUsd: "0", unstakedUsd: "0", stakedCount: 0, unstakedCount: 0 },
    });
    await user.hover(view.trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.querySelector(".coin-info")).toHaveTextContent("xGNS");
    expect(tooltip).toHaveTextContent("34");
    expect(mockGetPositions).not.toHaveBeenCalled();
  });

  it("omits the xGNS row when the amount is unavailable", async () => {
    const user = userEvent.setup();
    const view = renderDetail({
      balanceDetailInfo: { ...props.balanceDetailInfo, stakedGns: "12.5" },
      positionSummary: { stakedUsd: "0", unstakedUsd: "0", stakedCount: 0, unstakedCount: 0 },
    });
    await user.hover(view.trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.querySelector(".coin-info")).not.toBeInTheDocument();
  });

  it("hides the zero xGNS row for an LP-only wallet", async () => {
    const user = userEvent.setup();
    mockGetPositions.mockResolvedValue(page());
    const view = renderDetail({
      balanceDetailInfo: { ...props.balanceDetailInfo, stakedXgnsAmount: "0" },
      positionSummary: { stakedUsd: "12.5", unstakedUsd: "0", stakedCount: 1, unstakedCount: 0 },
    });
    await user.hover(view.trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("$12.5");
    expect(tooltip.querySelector(".coin-info")).not.toBeInTheDocument();
  });

  describe("missing GNS price with active xGNS", () => {
    const mixed = {
      balanceDetailInfo: {
        ...props.balanceDetailInfo,
        stakedBalance: "-",
        stakedGns: "-",
        stakedXgnsAmount: "10",
      },
      positionSummary: { stakedUsd: "120", unstakedUsd: "0", stakedCount: 1, unstakedCount: 0 },
    };

    it("keeps the aggregate unavailable while the LP subtotal and rows open on hover", async () => {
      mockGetPositions.mockResolvedValue(page());
      const user = userEvent.setup();
      const view = renderDetail(mixed, "-");
      await user.hover(view.trigger);
      await screen.findByText("ID #1");
      const tooltip = screen.getByRole("tooltip");
      expect(subtotals(tooltip)).toEqual([
        "Wallet:overral.stakedPosi.gnsLabel",
        "-",
        "Wallet:overral.stakedPosi.lpLabel",
        "$120",
      ]);
      expect(tooltip.querySelector(".coin-info")).toHaveTextContent("xGNS");
      expect(view.trigger).toHaveTextContent("-");
    });

    it("does not expose the breakdown on a wrong network", async () => {
      const user = userEvent.setup();
      const view = renderDetail({ ...mixed, isSwitchNetwork: true }, "-");
      await user.hover(view.trigger);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      expect(mockGetPositions).not.toHaveBeenCalled();
    });
  });

  it("shows an unavailable LP summary as unavailable, not $0, beside real GNS value", async () => {
    const user = userEvent.setup();
    const view = renderDetail(
      {
        balanceDetailInfo: { ...props.balanceDetailInfo, stakedBalance: "-", stakedGns: "12.5", stakedXgnsAmount: "1" },
        positionSummary: null,
      },
      "-",
    );
    await user.hover(view.trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(subtotals(tooltip)).toEqual([
      "Wallet:overral.stakedPosi.gnsLabel",
      "$12.5",
      "Wallet:overral.stakedPosi.lpLabel",
      "-",
    ]);
    expect(mockGetPositions).not.toHaveBeenCalled();
  });

  it("keeps shown rows usable when the pointer moves into floating content and scrolls", async () => {
    mockTooltipGeometry();
    const pending = deferred();
    mockGetPositions.mockResolvedValueOnce(page(rows(1, 20), 40)).mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail();
    await user.pointer({ target: view.trigger, coords: { clientX: 376, clientY: 295 } });
    await screen.findByText("ID #20");
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveStyle({ visibility: "visible" }));
    const region = screen.getByRole("region");
    await user.pointer({ target: region, coords: { clientX: 340, clientY: 450 } });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    Object.defineProperties(region, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, value: 600 },
    });
    fireEvent.scroll(region);
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledTimes(2));
    expect(screen.getByText("ID #1")).toBeInTheDocument();
    await act(async () => pending.resolve(page(rows(21, 20), 40)));
    await screen.findByText("ID #40");
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    expect(screen.getByText("ID #1")).toBeInTheDocument();
  });

  it("does not carry a shown floating latch into a different cached wallet scope", async () => {
    mockTooltipGeometry();
    mockGetPositions.mockResolvedValueOnce(page());
    const user = userEvent.setup();
    const view = renderDetail();
    await user.pointer({ target: view.trigger, coords: { clientX: 376, clientY: 295 } });
    await screen.findByText("ID #1");
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveStyle({ visibility: "visible" }));
    await user.pointer({ target: screen.getByRole("region"), coords: { clientX: 340, clientY: 450 } });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    expect(screen.getByText("ID #1")).toBeInTheDocument();
    const key = [...view.client.getQueryCache().getAll()[0].queryKey];
    key[2] = "wallet-b";
    view.client.setQueryData(key, { pages: [page(rows(101))], pageParams: [1] });
    mockAddress = "wallet-b";
    view.refresh();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByText("ID #101")).not.toBeInTheDocument();
    expect(mockGetPositions).toHaveBeenCalledTimes(1);
    await user.pointer({ target: view.trigger, coords: { clientX: 376, clientY: 295 } });
    await screen.findByText("ID #101");
    expect(screen.queryByText("ID #1")).not.toBeInTheDocument();
  });

  it("never opens after leaving before the response", async () => {
    const pending = deferred();
    mockGetPositions.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail();
    await user.hover(view.trigger);
    await user.unhover(view.trigger);
    await act(async () => pending.resolve(page()));
    await waitFor(() => expect(view.client.getQueryCache().getAll()[0].state.status).toBe("success"));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByText("ID #1")).not.toBeInTheDocument();
  });

  it("starts on keyboard focus and does not pop open after blur", async () => {
    const pending = deferred();
    mockGetPositions.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail();
    await user.tab();
    expect(view.trigger).toHaveFocus();
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await user.tab();
    await act(async () => pending.resolve(page()));
    await waitFor(() => expect(view.client.getQueryCache().getAll()[0].state.status).toBe("success"));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens the first usable response while keyboard focus remains on the amount", async () => {
    const pending = deferred();
    mockGetPositions.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail();
    await user.tab();
    expect(view.trigger).toHaveFocus();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await act(async () => pending.resolve(page()));
    await screen.findByText("ID #1");
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("closes old rows while a changed wallet or chain is pending", async () => {
    mockGetPositions.mockResolvedValueOnce(page());
    const user = userEvent.setup();
    const view = renderDetail();
    await user.hover(view.trigger);
    await screen.findByText("ID #1");
    const pending = deferred();
    mockGetPositions.mockReturnValue(pending.promise);
    mockAddress = "wallet-b";
    view.refresh();
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledWith("wallet-b", expect.anything()));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByText("ID #1")).not.toBeInTheDocument();
    mockChain = "chain-b";
    view.refresh();
    await waitFor(() => expect(mockGetPositions).toHaveBeenCalledTimes(3));
    await act(async () => pending.resolve(page(rows(101))));
    await screen.findByText("ID #101");
    expect(screen.queryByText("ID #1")).not.toBeInTheDocument();
  });

  it("advances filtered raw pages before mounting any floating content", async () => {
    const pending = deferred();
    mockGetPositions
      .mockResolvedValueOnce(
        page(
          rows(1).map(row => ({ ...row, staked: false })),
          3,
        ),
      )
      .mockResolvedValueOnce(
        page(
          rows(2).map(row => ({ ...row, closed: true })),
          3,
        ),
      )
      .mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    const view = renderDetail();
    await user.hover(view.trigger);
    await waitFor(() => expect(mockGetPositions.mock.calls.map(call => call[1].page)).toEqual([1, 2, 3]));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await act(async () => pending.resolve(page(rows(3), 3)));
    await screen.findByText("ID #3");
    expect(screen.queryByText("ID #1")).not.toBeInTheDocument();
  });

  it("stops hidden filtered-page traversal on failure without a blank popup", async () => {
    mockGetPositions
      .mockResolvedValueOnce(
        page(
          rows(1).map(row => ({ ...row, closed: true })),
          3,
        ),
      )
      .mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    const view = renderDetail();
    await user.hover(view.trigger);
    await waitFor(() => expect(view.client.getQueryCache().getAll()[0].state.status).toBe("error"));
    expect(mockGetPositions.mock.calls.map(call => call[1].page)).toEqual([1, 2]);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it.each(["hover", "focus"])("recovers a failed LP preload on %s", async interaction => {
    mockGetPositions.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(page(rows(7)));
    const user = userEvent.setup();
    const view = renderDetail();
    await waitFor(() => expect(view.client.getQueryCache().getAll()[0].state.status).toBe("error"));
    if (interaction === "hover") await user.hover(view.trigger);
    else act(() => view.trigger.focus());
    expect(await screen.findByText("ID #7")).toBeVisible();
    expect(mockGetPositions).toHaveBeenCalledTimes(2);
  });

  it.each(["empty", "filtered", "error"])("never shows a blank %s response", async state => {
    if (state === "error") mockGetPositions.mockRejectedValue(new Error("offline"));
    else
      mockGetPositions.mockResolvedValue(
        state === "empty" ? page([]) : page(rows(1).map(row => ({ ...row, closed: true }))),
      );
    const user = userEvent.setup();
    const view = renderDetail();
    if (state === "error") {
      await waitFor(() => expect(view.client.getQueryCache().getAll()[0].state.status).toBe("error"));
    }
    await user.hover(view.trigger);
    await waitFor(() =>
      expect(view.client.getQueryCache().getAll()[0].state.status).toBe(state === "error" ? "error" : "success"),
    );
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(mockGetPositions).toHaveBeenCalledTimes(state === "error" ? 2 : 1);
  });

  it("does not request positions for a zero staked count", async () => {
    const user = userEvent.setup();
    const view = renderDetail({ positionSummary: { stakedCount: 0 } as PositionSummaryResponse });
    await user.hover(view.trigger);
    expect(mockGetPositions).not.toHaveBeenCalled();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

describe("claimable rewards breakdown", () => {
  const fee: PortfolioRewardClaimTarget = { id: "LP_FEE:position=1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };
  const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
  const sections = (
    ["SWAP_FEES", "POSITION_STAKING_REWARDS", "GNS_DELEGATION_REWARDS", "LAUNCHPAD_REWARDS"] as const
  ).map(section => ({ section, usdValue: "0", usdCoverage: "COMPLETE" as const, tokens: [] as never[] }));
  const rewards: PortfolioRewardsModel = {
    claimable: {
      usdValue: "667",
      usdCoverage: "COMPLETE",
      sections: sections.map(section => {
        if (section.section !== "SWAP_FEES" && section.section !== "GNS_DELEGATION_REWARDS") return section;
        const target = section.section === "SWAP_FEES" ? fee : emission;
        const usdValue = target === fee ? "7" : "660";
        return {
          ...section,
          usdValue,
          tokens: [{
            tokenPath: `gno.land/r/${target === fee ? "usdc" : "gns"}`,
            amount: "1000000",
            decimals: 6,
            usdValue,
            usdCoverage: "COMPLETE" as const,
            claimTargetIds: [target.id],
          }],
        };
      }),
    },
    claimed: {
      usdValue: "20",
      usdCoverage: "COMPLETE",
      sections: sections.map(section =>
        section.section === "GNS_DELEGATION_REWARDS"
          ? {
              ...section,
              usdValue: "20",
              tokens: [{
                tokenPath: "gno.land/r/gns",
                amount: "40000000",
                decimals: 6,
                usdValue: "20",
                usdCoverage: "COMPLETE" as const,
                claimTargetIds: [],
              }],
            }
          : section,
      ),
    },
    claimTargets: [fee, emission],
  };
  const rewardProps = {
    positionSummary: { stakedCount: 0 } as PositionSummaryResponse,
    balanceDetailInfo: {
      ...props.balanceDetailInfo,
      stakedBalance: "0",
      claimableRewards: "667",
      totalClaimedRewards: "20",
    },
    portfolioRewards: rewards,
  };

  afterEach(() => clients.splice(0).forEach(client => client.clear()));

  it("offers section claims before a limit without a warning and keeps claimed history read-only", async () => {
    const user = userEvent.setup();
    renderDetail(rewardProps, "$1");
    const amount = screen.getByText("$667", { selector: ".value.has-tooltip" });
    await user.hover(amount);
    let tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Wallet:overral.rewardBreakdown.section.swapFees");
    expect(within(tooltip).getByRole("button", { name: /section.swapFees/ })).toBeEnabled();
    expect(tooltip).not.toHaveTextContent("Wallet:overral.claimAll.limit");
    await user.unhover(amount);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    const historyAmount = screen.getByText("$20", { selector: ".value.has-tooltip" });
    act(() => historyAmount.focus());
    tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Wallet:overral.rewardBreakdown.section.gnsDelegation");
    expect(within(tooltip).queryByRole("button")).toBeNull();
    await user.tab();
    expect(within(tooltip).getByRole("region", { name: "Wallet:overral.totalClaimed.label" })).toHaveFocus();
  });

  it("blocks only the affected claims without changing their labels", async () => {
    const claim = jest.fn();
    const controls = { ...props.claimControls, claim, refreshingTargetIds: new Set([fee.id]) };
    renderDetail({ ...rewardProps, claimControls: controls }, "$1");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeDisabled();

    act(() => screen.getByText("$667", { selector: ".value.has-tooltip" }).focus());
    const tooltip = await screen.findByRole("tooltip");
    expect(within(tooltip).getByRole("button", {
      name: "Wallet:overral.rewardBreakdown.claim Wallet:overral.rewardBreakdown.section.swapFees",
    })).toBeDisabled();
    const otherClaim = within(tooltip).getByRole("button", {
      name: "Wallet:overral.rewardBreakdown.claim Wallet:overral.rewardBreakdown.section.gnsDelegation",
    });
    expect(otherClaim).toBeEnabled();
    await userEvent.click(otherClaim);
    expect(claim).toHaveBeenCalledWith(emission.id, [emission], "660", "Wallet:overral.rewardBreakdown.section.gnsDelegation");
  });

  it("keeps the claim pending until its refresh completes", async () => {
    const claim = jest.fn().mockResolvedValue({ status: "success" });
    let completeRefresh!: () => void;
    const RefreshFlow = () => {
      const [refreshing, setRefreshing] = useState(true);
      completeRefresh = () => setRefreshing(false);
      const controls = usePortfolioRewardClaimControls("chain:wallet", {
        claim,
        isClaiming: false,
        refreshingTargetIds: refreshing ? new Set([fee.id]) : new Set(),
      });
      return <WalletBalanceDetail {...props} {...rewardProps} claimControls={controls} />;
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 60_000 } } });
    clients.push(client);
    render(
      <QueryClientProvider client={client}>
        <JotaiProvider>
          <GnoswapThemeProvider>
            <RefreshFlow />
          </GnoswapThemeProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeDisabled();
    act(() => completeRefresh());
    expect(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeEnabled();
  });

  it("keeps Claim All available when the refreshing target is outside the current selection", async () => {
    const claimAll = jest.fn();
    const controls = { ...props.claimControls, refreshingTargetIds: new Set(["other-target"]) };
    renderDetail({ ...rewardProps, claimControls: controls, claimAll }, "$1");

    const button = screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(claimAll).toHaveBeenCalledTimes(1);
  });

  it("rechecks the known limit on another click, supports keyboard claims, and rechecks a changed selection", async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "limit" })
      .mockResolvedValueOnce({ status: "success" })
      .mockResolvedValueOnce({ status: "limit" });
    const ClaimFlow = () => {
      const [currentRewards, setCurrentRewards] = useState(rewards);
      const claim = useCallback(async (targets: PortfolioRewardClaimTarget[], options: { usdValue: string | null }) => {
        const result = await execute(targets, options);
        if (result.status === "success") {
          const completed = new Set(targets.map(target => target.id));
          setCurrentRewards(current => ({
            ...current,
            claimTargets: current.claimTargets.filter(target => !completed.has(target.id)),
            claimable: {
              ...current.claimable,
              usdValue: "660",
              sections: current.claimable.sections.map(section =>
                section.section === "SWAP_FEES" ? { ...section, usdValue: "0", tokens: [] } : section,
              ),
            },
          }));
        }
        return result;
      }, []);
      const controls = usePortfolioRewardClaimControls("chain:wallet", {
        claim,
        isClaiming: false,
        refreshingTargetIds: new Set(),
      });
      return (
        <WalletBalanceDetail
          {...props}
          {...rewardProps}
          portfolioRewards={currentRewards}
          balanceDetailInfo={{ ...rewardProps.balanceDetailInfo, claimableRewards: currentRewards.claimable.usdValue ?? "-" }}
          claimControls={controls}
          claimAll={() => controls.claimAll(currentRewards.claimTargets, currentRewards.claimable.usdValue)}
        />
      );
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 60_000 } } });
    clients.push(client);
    render(
      <QueryClientProvider client={client}>
        <JotaiProvider>
          <GnoswapThemeProvider>
            <ClaimFlow />
          </GnoswapThemeProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Wallet:overral.claimAll.btn" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Wallet:overral.claimAll.limit");
    expect(execute).toHaveBeenCalledWith([fee, emission], { usdValue: "667", claimAll: true });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    await user.click(screen.getByRole("button", {
      name: "Wallet:overral.claimAll.limitIcon Wallet:overral.claimAll.btn",
    }));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Wallet:overral.claimAll.limit");
    expect(execute).toHaveBeenCalledTimes(2);

    const amount = screen.getByText("$667", { selector: ".value.has-tooltip" });
    act(() => amount.focus());
    await user.tab();
    await user.tab();
    const feeClaim = within(tooltip).getByRole("button", {
      name: "Wallet:overral.rewardBreakdown.claim Wallet:overral.rewardBreakdown.section.swapFees",
    });
    expect(feeClaim).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(execute).toHaveBeenCalledWith([fee], {
      usdValue: "7",
      subject: "Wallet:overral.rewardBreakdown.section.swapFees",
    }));
    await waitFor(() => expect(feeClaim).not.toBeInTheDocument());
    expect(within(tooltip).getByRole("button", {
      name: "Wallet:overral.rewardBreakdown.claim Wallet:overral.rewardBreakdown.section.gnsDelegation",
    })).toBeEnabled();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    await user.click(screen.getByRole("button", {
      name: "Wallet:overral.claimAll.limitIcon Wallet:overral.claimAll.btn",
    }));
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(4));
    expect(execute).toHaveBeenLastCalledWith([emission], { usdValue: "660", claimAll: true });
    const reopened = await screen.findByRole("tooltip");
    expect(reopened).toHaveTextContent("Wallet:overral.claimAll.limit");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Wallet:overral.claimAll.btn/ })).toBeEnabled(),
    );

    expect(within(reopened).getByRole("button", {
      name: "Wallet:overral.rewardBreakdown.claim Wallet:overral.rewardBreakdown.section.gnsDelegation",
    })).toBeEnabled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    act(() => screen.getByText("$20", { selector: ".value.has-tooltip" }).focus());
    const history = await screen.findByRole("tooltip");
    expect(history).toHaveTextContent("Wallet:overral.rewardBreakdown.section.gnsDelegation");
    expect(within(history).queryByRole("button")).toBeNull();
  });
});
