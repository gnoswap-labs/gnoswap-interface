import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider } from "jotai";

import type { PortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";
import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import RewardBreakdownTooltipContent, { RewardBreakdownTooltipContentProps } from "./RewardBreakdownTooltipContent";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) => (values ? `${key}(${Object.values(values).join("|")})` : key),
  }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));

const token = (path: string, symbol: string, decimals = 6): TokenModel => ({
  type: "GRC20",
  chainId: "gnoland1",
  createdAt: "",
  name: symbol,
  path,
  decimals,
  symbol,
  displaySymbol: symbol,
  logoURI: "",
  priceID: path,
});
const tokens = [token("usdc", "USDC"), token("gnot", "GNOT"), token("gns", "GNS"), token("bubble", "BUBBLE", 18)];

const fee17: PortfolioRewardClaimTarget = { id: "LP_FEE:position=17", type: "LP_FEE", positionId: "17" };
const fee42: PortfolioRewardClaimTarget = { id: "LP_FEE:position=42", type: "LP_FEE", positionId: "42" };
const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const claimTargets = [fee17, fee42, emission];

const row = (
  tokenPath: string,
  amount: string,
  decimals: number,
  usd: Pick<PortfolioRewardTokenModel, "usdValue" | "usdCoverage">,
  claimTargetIds: string[] = [],
): PortfolioRewardTokenModel => ({ tokenPath, amount, decimals, ...usd, claimTargetIds });

const bucket: PortfolioRewardBucketModel = {
  usdValue: "672.5",
  usdCoverage: "PARTIAL",
  sections: [
    {
      section: "SWAP_FEES",
      usdValue: "12.5",
      usdCoverage: "COMPLETE",
      tokens: [
        row("usdc", "12000000", 6, { usdValue: "12", usdCoverage: "COMPLETE" }, [fee17.id, fee42.id]),
        row("gnot", "2500000", 6, { usdValue: "0.5", usdCoverage: "COMPLETE" }, [fee17.id]),
      ],
    },
    { section: "POSITION_STAKING_REWARDS", usdValue: "0", usdCoverage: "COMPLETE", tokens: [] },
    {
      section: "GNS_DELEGATION_REWARDS",
      usdValue: "660",
      usdCoverage: "COMPLETE",
      tokens: [row("gns", "1320000000", 6, { usdValue: "660", usdCoverage: "COMPLETE" }, [emission.id])],
    },
    {
      section: "LAUNCHPAD_REWARDS",
      usdValue: null,
      usdCoverage: "NONE",
      tokens: [
        row("bubble", "123456789012345678901", 18, { usdValue: null, usdCoverage: "NONE" }),
        row("gno.land/r/demo/delisted", "7", 0, { usdValue: null, usdCoverage: "NONE" }),
      ],
    },
  ],
};

const controls = (overrides: Partial<PortfolioRewardClaimControls> = {}): PortfolioRewardClaimControls => ({
  isClaiming: false,
  isClaimingAll: false,
  claimingKey: null,
  limitExceeded: true,
  limitedKeys: new Set(),
  limitNotice: 1,
  claimAll: jest.fn(),
  claim: jest.fn(),
  ...overrides,
});

const renderBreakdown = (props: Partial<RewardBreakdownTooltipContentProps> = {}) =>
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <RewardBreakdownTooltipContent label="Claimable" bucket={bucket} tokens={tokens} {...props} />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

// Logos and button labels repeat the symbol, so rows are found by their symbol cell.
const symbolRow = (symbol: string) =>
  Array.from(document.querySelectorAll(".symbol"))
    .find(element => element.textContent === symbol)!
    .closest("li")!;

const sectionHeaders = (container: HTMLElement) =>
  Array.from(container.querySelectorAll(".section > .list"), header => header.textContent);

describe("RewardBreakdownTooltipContent", () => {
  it("always lists the four sections and keeps a real $0 apart from an unvalued subtotal", () => {
    const { container } = renderBreakdown();

    expect(sectionHeaders(container)).toEqual([
      "Wallet:overral.rewardBreakdown.section.swapFees$12.5",
      "Wallet:overral.rewardBreakdown.section.positionStaking$0",
      "Wallet:overral.rewardBreakdown.section.gnsDelegation$660",
      "Wallet:overral.rewardBreakdown.section.launchpad-",
    ]);
  });

  it("formats each raw amount with its own decimals without rounding through numbers", () => {
    renderBreakdown();

    expect(symbolRow("BUBBLE")).toHaveTextContent("123.456789012345678901");
    expect(symbolRow("GNS")).toHaveTextContent("1,320");
    expect(symbolRow("GNOT")).toHaveTextContent("2.5");
    expect(symbolRow("delisted")).toHaveTextContent("7");
  });

  it("marks unpriced rewards and explains that USD values exclude them", () => {
    renderBreakdown();

    expect(symbolRow("BUBBLE")).toHaveTextContent("Wallet:overral.rewardBreakdown.noPrice");
    expect(symbolRow("USDC")).not.toHaveTextContent("Wallet:overral.rewardBreakdown.noPrice");
    expect(screen.getByText("Wallet:overral.rewardBreakdown.missingPrice")).toBeInTheDocument();
  });

  it("shows recorded USD without a missing-price note when coverage was never recorded", () => {
    renderBreakdown({
      bucket: {
        usdValue: "12.5",
        usdCoverage: "UNKNOWN",
        sections: bucket.sections.map(section =>
          section.section === "SWAP_FEES"
            ? {
                ...section,
                usdCoverage: "UNKNOWN",
                tokens: section.tokens.map(item => ({ ...item, usdCoverage: "UNKNOWN", claimTargetIds: [] })),
              }
            : { ...section, usdValue: "0", usdCoverage: "COMPLETE", tokens: [] },
        ),
      },
    });

    expect(screen.getByText("Wallet:overral.rewardBreakdown.section.swapFees").closest(".list")).toHaveTextContent(
      "$12.5",
    );
    expect(screen.queryByText("Wallet:overral.rewardBreakdown.missingPrice")).not.toBeInTheDocument();
    expect(screen.queryByText("Wallet:overral.rewardBreakdown.noPrice")).not.toBeInTheDocument();
  });

  it("offers no claim actions until Claim All has exceeded the limit", () => {
    renderBreakdown();

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("Wallet:overral.claimAll.limit")).not.toBeInTheDocument();
  });

  it("claims a token-only row directly with its known USD", async () => {
    const claimControls = controls();
    renderBreakdown({ claim: { targets: claimTargets, controls: claimControls } });

    expect(screen.getByRole("status")).toHaveTextContent("Wallet:overral.claimAll.limit");
    await userEvent.click(screen.getByRole("button", { name: "Wallet:overral.rewardBreakdown.claim GNS" }));

    expect(claimControls.claim).toHaveBeenCalledWith(emission.id, [emission], "660");
  });

  it("lets a position row expand into per-position claims that name the other tokens they collect", async () => {
    const claimControls = controls();
    renderBreakdown({ claim: { targets: claimTargets, controls: claimControls } });
    const toggle = screen.getByRole("button", { name: "Wallet:overral.rewardBreakdown.select USDC" });
    const list = document.getElementById(toggle.getAttribute("aria-controls") ?? "");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(list).not.toBeVisible();

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(list).toBeVisible();
    const items = within(list!).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Wallet:overral.rewardBreakdown.target.position(17)");
    expect(items[0]).toHaveTextContent("Wallet:overral.rewardBreakdown.alsoClaims(GNOT)");
    expect(items[1]).toHaveTextContent("Wallet:overral.rewardBreakdown.target.position(42)");
    expect(items[1]).not.toHaveTextContent("Wallet:overral.rewardBreakdown.alsoClaims");

    await userEvent.click(within(items[1]).getByRole("button"));
    expect(claimControls.claim).toHaveBeenCalledWith(fee42.id, [fee42], null);
  });

  it("explains what a single-position row also collects next to its direct claim", () => {
    renderBreakdown({ claim: { targets: claimTargets, controls: controls() } });

    const gnotRow = symbolRow("GNOT");
    expect(gnotRow).toHaveTextContent(
      "Wallet:overral.rewardBreakdown.target.position(17) · Wallet:overral.rewardBreakdown.alsoClaims(USDC)",
    );
    expect(within(gnotRow!).getByRole("button", { name: "Wallet:overral.rewardBreakdown.claim GNOT" })).toBeEnabled();
  });

  it("waits for the claim in progress and flags claims that exceed the limit on their own", () => {
    renderBreakdown({
      claim: {
        targets: claimTargets,
        controls: controls({ isClaiming: true, claimingKey: emission.id, limitedKeys: new Set([fee17.id]) }),
      },
    });

    screen
      .getAllByRole("button", { name: /Wallet:overral.rewardBreakdown.claim/ })
      .forEach(button => expect(button).toBeDisabled());
    expect(symbolRow("GNOT")).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
    expect(symbolRow("GNS")).not.toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
  });
});
