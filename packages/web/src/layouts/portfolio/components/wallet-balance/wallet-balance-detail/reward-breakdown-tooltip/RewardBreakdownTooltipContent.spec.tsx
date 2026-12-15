import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider } from "jotai";

import type { PortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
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

const fee17: PortfolioRewardClaimTarget = {
  id: "LP_FEE:position=17", type: "LP_FEE", positionId: "17",
  tokenAmounts: [{ tokenPath: "usdc", amount: "5000000" }, { tokenPath: "gnot", amount: "2500000" }],
};
const fee42: PortfolioRewardClaimTarget = { id: "LP_FEE:position=42", type: "LP_FEE", positionId: "42", tokenAmounts: [{ tokenPath: "usdc", amount: "7000000" }] };
const staking17: PortfolioRewardClaimTarget = { id: "LP_STAKING:position=17", type: "LP_STAKING", positionId: "17", tokenAmounts: [{ tokenPath: "gns", amount: "1320000000" }] };
const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const protocolUsdc: PortfolioRewardClaimTarget = {
  id: "GOV_PROTOCOL:token=usdc",
  type: "GOV_PROTOCOL",
  tokenPath: "usdc",
};
const launchEmission: PortfolioRewardClaimTarget = { id: "LAUNCH_EMISSION", type: "LAUNCH_EMISSION" };
const launchProtocolUsdc: PortfolioRewardClaimTarget = {
  id: "LAUNCH_PROTOCOL:token=usdc",
  type: "LAUNCH_PROTOCOL",
  tokenPath: "usdc",
};
const deposit5: PortfolioRewardClaimTarget = {
  id: "LAUNCH_DEPOSIT:project=p:deposit=5",
  type: "LAUNCH_DEPOSIT",
  projectId: "p",
  depositId: "5",
};
const deposit6: PortfolioRewardClaimTarget = {
  id: "LAUNCH_DEPOSIT:project=p:deposit=6",
  type: "LAUNCH_DEPOSIT",
  projectId: "p",
  depositId: "6",
};
const claimTargets = [fee17, fee42, staking17, emission, protocolUsdc, launchEmission, launchProtocolUsdc, deposit5, deposit6];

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

const [swapFeesSection] = bucket.sections;
const stakingSection: PortfolioRewardSectionModel = {
  section: "POSITION_STAKING_REWARDS",
  usdValue: "9",
  usdCoverage: "COMPLETE",
  tokens: [row("gns", "9000000", 6, { usdValue: "9", usdCoverage: "COMPLETE" }, [staking17.id])],
};
const governanceSection: PortfolioRewardSectionModel = {
  section: "GNS_DELEGATION_REWARDS",
  usdValue: "672",
  usdCoverage: "COMPLETE",
  tokens: [
    row("gns", "1320000000", 6, { usdValue: "660", usdCoverage: "COMPLETE" }, [emission.id, launchEmission.id]),
    row("usdc", "12000000", 6, { usdValue: "12", usdCoverage: "COMPLETE" }, [protocolUsdc.id, launchProtocolUsdc.id]),
  ],
};
const launchpadSection: PortfolioRewardSectionModel = {
  section: "LAUNCHPAD_REWARDS",
  usdValue: "3",
  usdCoverage: "PARTIAL",
  tokens: [
    row("bubble", "5000000000000000000", 18, { usdValue: null, usdCoverage: "NONE" }, [deposit5.id, deposit6.id]),
    row("usdc", "3000000", 6, { usdValue: "3", usdCoverage: "COMPLETE" }, [deposit5.id]),
  ],
};
// Every section holds something to claim, as after Claim All exceeded the limit.
const claimable: PortfolioRewardBucketModel = {
  usdValue: "696.5",
  usdCoverage: "PARTIAL",
  sections: [swapFeesSection, stakingSection, governanceSection, launchpadSection],
};

const swapFeesKey = `${fee17.id} ${fee42.id}`;
const governanceKey = `${emission.id} ${protocolUsdc.id} ${launchEmission.id} ${launchProtocolUsdc.id}`;
const launchpadKey = `${deposit5.id} ${deposit6.id}`;

const controls = (overrides: Partial<PortfolioRewardClaimControls> = {}): PortfolioRewardClaimControls => ({
  isClaiming: false,
  isClaimingAll: false,
  claimingKey: null,
  limitExceeded: true,
  limitedKeys: new Set(),
  limitNotice: 1,
  refreshingTargetIds: new Set(),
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

const renderClaiming = (
  claimControls: PortfolioRewardClaimControls,
  props: Partial<RewardBreakdownTooltipContentProps> = {},
) => renderBreakdown({ bucket: claimable, claim: { targets: claimTargets, controls: claimControls }, ...props });

// Logos and button labels repeat the symbol, so rows are found by their symbol cell.
const symbolRow = (symbol: string) =>
  Array.from(document.querySelectorAll(".symbol"))
    .find(element => element.textContent === symbol)!
    .closest("li")!;

const sectionTitle = (name: string) => `Wallet:overral.rewardBreakdown.section.${name}`;

// Button names repeat the title, so sections are found by their title element.
const sectionNamed = (name: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(".section")).find(
    element => element.querySelector(".section-heading > .title")?.textContent === sectionTitle(name),
  )!;

const claimName = (...subject: string[]) => ["Wallet:overral.rewardBreakdown.claim", ...subject].join(" ");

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

  it("shows recorded USD when coverage was never recorded", () => {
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
  });

  it("offers no claim actions in a read-only breakdown", () => {
    renderBreakdown();

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("Wallet:overral.claimAll.limit")).not.toBeInTheDocument();
  });

  it("puts each Claim button beside its subtotal and keeps token rows read-only", () => {
    const { container } = renderClaiming(controls());

    expect(screen.getByRole("status")).toHaveTextContent("Wallet:overral.claimAll.limit");
    const names = ["swapFees", "positionStaking", "gnsDelegation", "launchpad"];
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(names.length);
    names.forEach((name, index) => {
      const heading = sectionNamed(name).querySelector<HTMLElement>(".section-heading")!;
      expect(buttons[index]).toHaveAccessibleName(claimName(sectionTitle(name)));
      expect(within(heading).getByRole("button")).toBe(buttons[index]);
      expect(buttons[index].previousElementSibling).toHaveClass("subtotal");
    });
    expect(container.querySelectorAll(".rows button, .rows [aria-expanded]")).toHaveLength(0);
    expect(container.querySelector(".targets")).toBeNull();
  });

  it("claims a section as one action, once per shared target, with its complete USD", async () => {
    const claimControls = controls();
    renderClaiming(claimControls);

    await userEvent.click(screen.getByRole("button", { name: claimName(sectionTitle("swapFees")) }));
    expect(claimControls.claim).toHaveBeenLastCalledWith(swapFeesKey, [fee17, fee42], "12.5", sectionTitle("swapFees"));

    await userEvent.click(screen.getByRole("button", { name: claimName(sectionTitle("positionStaking")) }));
    expect(claimControls.claim).toHaveBeenLastCalledWith(staking17.id, [staking17], "9", sectionTitle("positionStaking"));

    await userEvent.click(screen.getByRole("button", { name: claimName(sectionTitle("gnsDelegation")) }));
    expect(claimControls.claim).toHaveBeenLastCalledWith(
      governanceKey, [emission, launchEmission, protocolUsdc, launchProtocolUsdc], "672", sectionTitle("gnsDelegation"),
    );
    expect(claimControls.claim).toHaveBeenCalledTimes(3);
  });

  it("sends no USD for a section whose price coverage is incomplete", async () => {
    const claimControls = controls();
    renderClaiming(claimControls);

    await userEvent.click(screen.getByRole("button", { name: claimName(sectionTitle("launchpad")) }));

    expect(claimControls.claim).toHaveBeenCalledWith(launchpadKey, [deposit5, deposit6], null, sectionTitle("launchpad"));
  });

  it("hides the Claim button of sections with nothing to claim", () => {
    renderClaiming(controls(), {
      bucket: {
        ...claimable,
        sections: [
          { ...swapFeesSection, tokens: [] },
          { ...stakingSection, tokens: stakingSection.tokens.map(item => ({ ...item, amount: "0" })) },
          { ...governanceSection, tokens: governanceSection.tokens.map(item => ({ ...item, claimTargetIds: [] })) },
          launchpadSection,
        ],
      },
    });

    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(within(sectionNamed("launchpad")).getByRole("button")).toBeInTheDocument();
    expect(sectionNamed("positionStaking").querySelector(".section-heading")).toHaveTextContent("$9");
  });

  it("splits a section into its own targets only once that section exceeds the limit", async () => {
    const claimControls = controls({ limitedKeys: new Set([swapFeesKey]) });
    renderClaiming(claimControls);

    const swapFees = sectionNamed("swapFees");
    const list = swapFees.querySelector(".targets")!;
    expect(claimControls.claim).not.toHaveBeenCalled();
    expect(document.querySelectorAll(".targets")).toHaveLength(1);
    expect(swapFees.querySelector(".rows")!.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(swapFees).getByRole("status")).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
    const items = within(list as HTMLElement).getAllByRole("listitem");
    expect(items.map(item => item.querySelector(".content")?.textContent)).toEqual([
      "Wallet:overral.rewardBreakdown.target.position(17)",
      "Wallet:overral.rewardBreakdown.target.position(42)",
    ]);
    expect(within(items[0]).getByText("5 USDC · 2.5 GNOT")).toBeInTheDocument();
    expect(within(items[1]).getByText("7 USDC")).toBeInTheDocument();
    expect(within(items[0]).getByRole("button")).toHaveAccessibleName(
      claimName(sectionTitle("swapFees"), "Wallet:overral.rewardBreakdown.target.position(17)"),
    );

    await userEvent.click(within(items[1]).getByRole("button"));

    expect(claimControls.claim).toHaveBeenCalledTimes(1);
    expect(claimControls.claim).toHaveBeenCalledWith(
      fee42.id, [fee42], null, "Wallet:overral.rewardBreakdown.target.position(42)",
    );
  });

  it("does not expand a section when all of its claims are awaiting refresh", () => {
    renderClaiming(controls({ limitExceeded: false, refreshingTargetIds: new Set([fee17.id, fee42.id]) }));
    const section = sectionNamed("swapFees");
    expect(within(section).getByRole("button")).toBeDisabled();
    expect(section.querySelector(".targets")).toBeNull();
  });

  it("retains the section limit warning without individual actions when all targets are refreshing", () => {
    renderClaiming(controls({ limitedKeys: new Set([swapFeesKey]), refreshingTargetIds: new Set([fee17.id, fee42.id]) }));
    const section = sectionNamed("swapFees");
    expect(within(section).getByRole("status")).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
    expect(within(section).getByRole("button")).toBeDisabled();
    expect(section.querySelector(".targets")).toBeNull();
  });

  it("keeps unaffected targets claimable when another target in the same section is refreshing", async () => {
    const claimControls = controls({ limitExceeded: false, refreshingTargetIds: new Set([fee17.id]) });
    renderClaiming(claimControls);

    const swapFees = sectionNamed("swapFees");
    const sectionButton = within(swapFees).getByRole("button", {
      name: `Wallet:overral.rewardBreakdown.claim ${sectionTitle("swapFees")}`,
    });
    expect(sectionButton).toBeDisabled();
    expect(sectionButton).toHaveAttribute("aria-busy", "true");
    const list = swapFees.querySelector<HTMLElement>(".targets")!;
    const [affected, unaffected] = within(list).getAllByRole("listitem");
    expect(within(affected).getByRole("button")).toBeDisabled();
    expect(within(unaffected).getByRole("button")).toBeEnabled();
    await userEvent.click(within(unaffected).getByRole("button"));
    expect(claimControls.claim).toHaveBeenCalledWith(
      fee42.id, [fee42], null, "Wallet:overral.rewardBreakdown.target.position(42)",
    );
    expect(within(sectionNamed("positionStaking")).getByRole("button")).toBeEnabled();
  });

  it("groups split targets in the same card for all four reward sections", () => {
    const staking42: PortfolioRewardClaimTarget = {
      ...staking17, id: "LP_STAKING:position=42", positionId: "42",
    };
    const stakingKey = `${staking17.id} ${staking42.id}`;
    const staking = {
      ...stakingSection,
      tokens: stakingSection.tokens.map(token => ({ ...token, claimTargetIds: [staking17.id, staking42.id] })),
    };
    const claimControls = controls({ limitedKeys: new Set([swapFeesKey, stakingKey, governanceKey, launchpadKey]) });
    renderClaiming(claimControls, {
      bucket: { ...claimable, sections: [swapFeesSection, staking, governanceSection, launchpadSection] },
      claim: { controls: claimControls, targets: [...claimTargets, staking42] },
    });

    for (const [name, count] of [["swapFees", 2], ["positionStaking", 2], ["gnsDelegation", 4], ["launchpad", 2]] as const) {
      const card = sectionNamed(name).querySelector<HTMLElement>(".claim-target-card")!;
      expect(within(card).getByRole("status")).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
      expect(within(card).getAllByRole("listitem")).toHaveLength(count);
      expect(within(card).getAllByRole("button")).toHaveLength(count);
    }
  });

  it("distinguishes direct and Launchpad-routed targets when delegation rewards must be claimed separately", () => {
    renderClaiming(controls({ limitedKeys: new Set([governanceKey]) }));

    const items = within(sectionNamed("gnsDelegation").querySelector<HTMLElement>(".targets")!).getAllByRole(
      "listitem",
    );
    expect(items.map(item => item.querySelector(".content")?.textContent)).toEqual([
      "Wallet:overral.rewardBreakdown.target.emission",
      "Wallet:overral.rewardBreakdown.target.emission (HeaderFooter:launchpad)",
      "Wallet:overral.rewardBreakdown.target.protocolFee(USDC)",
      "Wallet:overral.rewardBreakdown.target.protocolFee(USDC) (HeaderFooter:launchpad)",
    ]);
    expect(within(items[3]).getByRole("button")).toHaveAccessibleName(
      claimName(sectionTitle("gnsDelegation"), "Wallet:overral.rewardBreakdown.target.protocolFee(USDC) (HeaderFooter:launchpad)"),
    );
  });

  it("only flags a section that has a single target, since it cannot be split further", () => {
    renderClaiming(controls({ limitedKeys: new Set([staking17.id]) }));

    const staking = sectionNamed("positionStaking");
    expect(within(staking).getByRole("status")).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
    expect(staking.querySelector(".targets")).toBeNull();
    expect(within(staking).getAllByRole("button")).toHaveLength(1);
  });

  it("keeps the other sections whole when one section exceeds the limit", () => {
    renderClaiming(controls({ limitedKeys: new Set([deposit5.id]) }));

    // A limit that belongs to a single deposit never splits or flags the section it is part of.
    expect(document.querySelector(".targets")).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getAllByRole("button")).toHaveLength(4);
  });

  it("keeps claim labels visible and disables duplicate claims while the selected action is busy", () => {
    renderClaiming(controls({ isClaiming: true, claimingKey: staking17.id }));

    const buttons = screen.getAllByRole("button");
    buttons.forEach(button => {
      expect(button).toBeDisabled();
      expect(within(button).getByText("Wallet:overral.rewardBreakdown.claim")).toBeVisible();
    });
    const busyButtons = screen.getAllByRole("button", { busy: true });
    expect(busyButtons).toEqual([within(sectionNamed("positionStaking")).getByRole("button")]);
  });

  it("flags an individual claim that exceeds the limit on its own", () => {
    renderClaiming(controls({ limitedKeys: new Set([swapFeesKey, fee42.id]) }));

    const [first, second] = within(sectionNamed("swapFees").querySelector<HTMLElement>(".targets")!).getAllByRole(
      "listitem",
    );
    expect(first).not.toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
    expect(second).toHaveTextContent("Wallet:overral.rewardBreakdown.itemLimit");
  });
});
