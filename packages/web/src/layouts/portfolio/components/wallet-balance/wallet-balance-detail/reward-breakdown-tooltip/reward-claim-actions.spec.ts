import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";

import { buildRewardRowClaims, getRewardClaimKey, getRewardRowKey } from "./reward-claim-actions";

const target = (id: string, type: PortfolioRewardClaimTarget["type"]): PortfolioRewardClaimTarget => ({ id, type });
const fee17 = { ...target("LP_FEE:position=17", "LP_FEE"), positionId: "17" };
const fee42 = { ...target("LP_FEE:position=42", "LP_FEE"), positionId: "42" };
const staking17 = { ...target("LP_STAKING:position=17", "LP_STAKING"), positionId: "17" };
const emission = target("GOV_EMISSION", "GOV_EMISSION");
const protocolUsdc = { ...target("GOV_PROTOCOL:token=usdc", "GOV_PROTOCOL"), tokenPath: "usdc" };
const deposit = { ...target("LAUNCH_DEPOSIT:project=p:deposit=1", "LAUNCH_DEPOSIT"), projectId: "p", depositId: "1" };
const targets = [fee17, fee42, staking17, emission, protocolUsdc, deposit];

const row = (
  tokenPath: string,
  claimTargets: PortfolioRewardClaimTarget[],
  usd: Pick<PortfolioRewardTokenModel, "usdValue" | "usdCoverage"> = { usdValue: "1", usdCoverage: "COMPLETE" },
): PortfolioRewardTokenModel => ({
  tokenPath,
  amount: "1",
  decimals: 6,
  ...usd,
  claimTargetIds: claimTargets.map(item => item.id),
});

const section = (name: PortfolioRewardSectionModel["section"], tokens: PortfolioRewardTokenModel[]) => ({
  section: name,
  usdValue: "1",
  usdCoverage: "COMPLETE" as const,
  tokens,
});

const bucket: PortfolioRewardBucketModel = {
  usdValue: "1",
  usdCoverage: "COMPLETE",
  sections: [
    section("SWAP_FEES", [
      row("usdc", [fee17, fee42]),
      row("gnot", [fee17], { usdValue: "5", usdCoverage: "COMPLETE" }),
    ]),
    section("POSITION_STAKING_REWARDS", [row("gns", [staking17], { usdValue: "9", usdCoverage: "COMPLETE" })]),
    section("GNS_DELEGATION_REWARDS", [
      row("gns", [emission], { usdValue: "2", usdCoverage: "COMPLETE" }),
      row("usdc", [protocolUsdc], { usdValue: null, usdCoverage: "NONE" }),
    ]),
    section("LAUNCHPAD_REWARDS", [row("bubble", [deposit], { usdValue: "4", usdCoverage: "COMPLETE" })]),
  ],
};

describe("buildRewardRowClaims", () => {
  const claims = buildRewardRowClaims(bucket, targets);

  it("offers each position separately when a row spans several position claims", () => {
    expect(claims.get(getRewardRowKey("SWAP_FEES", "usdc"))).toEqual({
      kind: "perTarget",
      actions: [
        { key: fee17.id, targets: [fee17], relatedTokenPaths: ["gnot"], usdValue: null },
        { key: fee42.id, targets: [fee42], relatedTokenPaths: [], usdValue: null },
      ],
    });
  });

  it("claims a single position directly but explains the other tokens it collects", () => {
    expect(claims.get(getRewardRowKey("SWAP_FEES", "gnot"))).toEqual({
      kind: "direct",
      action: { key: fee17.id, targets: [fee17], relatedTokenPaths: ["usdc"], usdValue: null },
    });
  });

  it("attributes the row USD only when the claim collects exactly that row", () => {
    expect(claims.get(getRewardRowKey("POSITION_STAKING_REWARDS", "gns"))).toEqual({
      kind: "direct",
      action: { key: staking17.id, targets: [staking17], relatedTokenPaths: [], usdValue: "9" },
    });
    expect(claims.get(getRewardRowKey("GNS_DELEGATION_REWARDS", "gns"))).toMatchObject({
      kind: "direct",
      action: { targets: [emission], usdValue: "2" },
    });
    expect(claims.get(getRewardRowKey("GNS_DELEGATION_REWARDS", "usdc"))).toMatchObject({
      kind: "direct",
      action: { targets: [protocolUsdc], usdValue: null },
    });
    expect(claims.get(getRewardRowKey("LAUNCHPAD_REWARDS", "bubble"))).toMatchObject({
      kind: "direct",
      action: { targets: [deposit], usdValue: "4" },
    });
  });

  it("keeps token-only claims together for a row with several of them", () => {
    const protocolGns = { ...target("GOV_PROTOCOL:token=gns", "GOV_PROTOCOL"), tokenPath: "gns" };
    const governance = buildRewardRowClaims(
      { ...bucket, sections: [section("GNS_DELEGATION_REWARDS", [row("gns", [emission, protocolGns])])] },
      [emission, protocolGns],
    );
    expect(governance.get(getRewardRowKey("GNS_DELEGATION_REWARDS", "gns"))).toEqual({
      kind: "direct",
      action: {
        key: getRewardClaimKey([emission, protocolGns]),
        targets: [emission, protocolGns],
        relatedTokenPaths: [],
        usdValue: "1",
      },
    });
  });

  it("gives the same claim scope the same key in every row", () => {
    expect(getRewardClaimKey([fee42, fee17])).toBe(getRewardClaimKey([fee17, fee42]));
    const usdcActions = claims.get(getRewardRowKey("SWAP_FEES", "usdc"));
    const gnotAction = claims.get(getRewardRowKey("SWAP_FEES", "gnot"));
    expect(usdcActions?.kind === "perTarget" && usdcActions.actions[0].key).toBe(
      gnotAction?.kind === "direct" && gnotAction.action.key,
    );
  });

  it("offers nothing for rows without claim targets", () => {
    const history = buildRewardRowClaims({ ...bucket, sections: [section("SWAP_FEES", [row("usdc", [])])] }, targets);
    expect(history.size).toBe(0);
  });
});
