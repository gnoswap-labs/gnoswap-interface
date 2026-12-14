import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";

import { buildRewardSectionClaims, getRewardClaimKey } from "./reward-claim-actions";

const target = (id: string, type: Exclude<PortfolioRewardClaimTarget["type"], "LP_FEE" | "LP_STAKING">): PortfolioRewardClaimTarget => ({ id, type });
const fee17: PortfolioRewardClaimTarget = { id: "LP_FEE:position=17", type: "LP_FEE", positionId: "17", tokenAmounts: [{ tokenPath: "usdc", amount: "1" }] };
const fee42: PortfolioRewardClaimTarget = { id: "LP_FEE:position=42", type: "LP_FEE", positionId: "42", tokenAmounts: [{ tokenPath: "usdc", amount: "1" }] };
const staking17: PortfolioRewardClaimTarget = { id: "LP_STAKING:position=17", type: "LP_STAKING", positionId: "17", tokenAmounts: [{ tokenPath: "gns", amount: "1" }] };
const emission = target("GOV_EMISSION", "GOV_EMISSION");
const protocolUsdc = { ...target("GOV_PROTOCOL:token=usdc", "GOV_PROTOCOL"), tokenPath: "usdc" };
const deposit = { ...target("LAUNCH_DEPOSIT:project=p:deposit=1", "LAUNCH_DEPOSIT"), projectId: "p", depositId: "1" };
const targets = [fee17, fee42, staking17, emission, protocolUsdc, deposit];

const row = (
  tokenPath: string,
  claimTargets: PortfolioRewardClaimTarget[],
  amount = "1000000",
): PortfolioRewardTokenModel => ({
  tokenPath,
  amount,
  decimals: 6,
  usdValue: "1",
  usdCoverage: "COMPLETE",
  claimTargetIds: claimTargets.map(item => item.id),
});

const section = (
  name: PortfolioRewardSectionModel["section"],
  tokens: PortfolioRewardTokenModel[],
  usd: Pick<PortfolioRewardSectionModel, "usdValue" | "usdCoverage"> = { usdValue: "152.4", usdCoverage: "COMPLETE" },
): PortfolioRewardSectionModel => ({ section: name, ...usd, tokens });

const bucketOf = (...sections: PortfolioRewardSectionModel[]): PortfolioRewardBucketModel => ({
  usdValue: "1",
  usdCoverage: "COMPLETE",
  sections,
});

describe("getRewardClaimKey", () => {
  it("gives the same targets the same key in any order, and one target its own id", () => {
    expect(getRewardClaimKey([fee42, fee17])).toBe(getRewardClaimKey([fee17, fee42]));
    expect(getRewardClaimKey([fee17])).toBe(fee17.id);
  });
});

describe("buildRewardSectionClaims", () => {
  const bucket = bucketOf(
    section("SWAP_FEES", [row("usdc", [fee17, fee42]), row("gnot", [fee17])]),
    section("POSITION_STAKING_REWARDS", [row("gns", [staking17])], { usdValue: "660", usdCoverage: "COMPLETE" }),
    section("GNS_DELEGATION_REWARDS", [row("gns", [emission]), row("usdc", [protocolUsdc])], {
      usdValue: "12",
      usdCoverage: "PARTIAL",
    }),
    section("LAUNCHPAD_REWARDS", [row("bubble", [deposit])], { usdValue: null, usdCoverage: "NONE" }),
  );
  const claims = buildRewardSectionClaims(bucket, targets);

  it("claims a target shared by several token rows once", () => {
    expect(claims.get("SWAP_FEES")?.action).toEqual({
      key: getRewardClaimKey([fee17, fee42]),
      targets: [fee17, fee42],
      usdValue: "152.4",
    });
  });

  it("gives each section only its own targets", () => {
    expect(claims.get("POSITION_STAKING_REWARDS")?.action.targets).toEqual([staking17]);
    expect(claims.get("GNS_DELEGATION_REWARDS")?.action.targets).toEqual([emission, protocolUsdc]);
    expect(claims.get("LAUNCHPAD_REWARDS")?.action.targets).toEqual([deposit]);
  });

  it("attributes the section USD only when it is complete", () => {
    expect(claims.get("POSITION_STAKING_REWARDS")?.action.usdValue).toBe("660");
    expect(claims.get("GNS_DELEGATION_REWARDS")?.action.usdValue).toBeNull();
    expect(claims.get("LAUNCHPAD_REWARDS")?.action.usdValue).toBeNull();
    const unknown = buildRewardSectionClaims(
      bucketOf(section("SWAP_FEES", [row("usdc", [fee17])], { usdValue: "5", usdCoverage: "UNKNOWN" })),
      targets,
    );
    expect(unknown.get("SWAP_FEES")?.action.usdValue).toBeNull();
  });

  it("does not attribute the section USD when a reward in it is not part of the claim", () => {
    const unclaimedRow = buildRewardSectionClaims(
      bucketOf(section("SWAP_FEES", [row("usdc", [fee17]), row("gnot", [])])),
      targets,
    );
    expect(unclaimedRow.get("SWAP_FEES")?.action).toMatchObject({ targets: [fee17], usdValue: null });

    const unknownTarget = buildRewardSectionClaims(bucketOf(section("SWAP_FEES", [row("usdc", [fee17, fee42])])), [
      fee17,
    ]);
    expect(unknownTarget.get("SWAP_FEES")?.action).toMatchObject({ targets: [fee17], usdValue: null });
  });

  it("offers nothing for sections that are empty, zero, or have no claimable targets", () => {
    const empty = buildRewardSectionClaims(
      bucketOf(
        section("SWAP_FEES", []),
        section("POSITION_STAKING_REWARDS", [row("gns", [staking17], "0")]),
        section("GNS_DELEGATION_REWARDS", [row("gns", [])]),
        section("LAUNCHPAD_REWARDS", [row("bubble", [deposit])]),
      ),
      [fee17],
    );
    expect(empty.size).toBe(0);
  });

  it("leaves out the targets of zero-quantity rows", () => {
    const withZero = buildRewardSectionClaims(
      bucketOf(section("SWAP_FEES", [row("usdc", [fee17]), row("gnot", [fee42], "0")])),
      targets,
    );
    expect(withZero.get("SWAP_FEES")?.action.targets).toEqual([fee17]);
  });

  it("splits a section into one claim per target that shares the claim scope of the section", () => {
    expect(claims.get("SWAP_FEES")?.targetActions).toEqual([
      { key: fee17.id, targets: [fee17], usdValue: null },
      { key: fee42.id, targets: [fee42], usdValue: null },
    ]);
    const single = claims.get("POSITION_STAKING_REWARDS");
    expect(single?.targetActions.map(action => action.key)).toEqual([single?.action.key]);
  });
});
