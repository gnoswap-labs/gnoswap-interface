import { NetworkClient } from "@common/clients/network-client";
import { PortfolioRewardSectionType } from "@models/portfolio/portfolio-rewards-model";

import { PortfolioRepositoryImpl } from "./portfolio-repository-impl";

type RawTarget = {
  id: string;
  type: string;
  positionId?: string;
  projectId?: string;
  depositId?: string;
  tokenPath?: string;
  tokenAmounts?: { tokenPath: string; amount: string }[];
};
type RawToken = {
  tokenPath: string;
  amount: string;
  decimals: number;
  usdValue: string | null;
  usdCoverage: string;
  claimTargetIds?: string[];
};
type RawSection = { section: string; tokens: RawToken[]; usdValue: string | null; usdCoverage: string };
type RawBucket = { sections: RawSection[]; usdValue: string | null; usdCoverage: string };
type RawPayload = { claimable: RawBucket; claimed: RawBucket; claimTargets: RawTarget[] };

const target: RawTarget = {
  id: "LP_FEE:position=17",
  type: "LP_FEE",
  positionId: "17",
  tokenAmounts: [{ tokenPath: "gno.land/r/token.TOKEN", amount: "123456789012345678901234567890" }],
};
const payload = (name: PortfolioRewardSectionType = "SWAP_FEES", claimTarget: RawTarget = target): RawPayload => ({
  claimable: {
    usdValue: "660.000000000000000001",
    usdCoverage: "PARTIAL",
    sections: [{
      section: name,
      usdValue: "660.000000000000000001",
      usdCoverage: "PARTIAL",
      tokens: [{
        tokenPath: "gno.land/r/token.TOKEN",
        amount: "123456789012345678901234567890",
        decimals: 18,
        usdValue: "660.000000000000000001",
        usdCoverage: "PARTIAL",
        claimTargetIds: [claimTarget.id],
      }],
    }],
  },
  claimed: {
    usdValue: "3",
    usdCoverage: "UNKNOWN",
    sections: [{
      section: name,
      usdValue: "3",
      usdCoverage: "UNKNOWN",
      tokens: [{ tokenPath: "ugnot", amount: "7", decimals: 6, usdValue: "3", usdCoverage: "UNKNOWN" }],
    }],
  },
  claimTargets: [{
    ...claimTarget,
    ...(claimTarget.tokenAmounts ? { tokenAmounts: claimTarget.tokenAmounts.map(amount => ({ ...amount })) } : {}),
  }],
});

const repositoryReturning = (data: unknown) => {
  const get = jest.fn().mockResolvedValue({ status: 200, data: { message: "OK", data } });
  return { get, repository: new PortfolioRepositoryImpl({ get } as unknown as NetworkClient) };
};

describe("PortfolioRepositoryImpl.getRewardsBySection", () => {
  it.each([
    ["SWAP_FEES", "/positions/rewards/fees", true],
    ["POSITION_STAKING_REWARDS", "/positions/rewards/staking", true],
    ["GNS_DELEGATION_REWARDS", "/governance/delegations/rewards", false],
    ["LAUNCHPAD_REWARDS", "/launchpad/rewards", false],
  ] as const)("requests %s with encoded address and applicable pool scope", async (section, path, supportsPool) => {
    const targets: Record<PortfolioRewardSectionType, RawTarget> = {
      SWAP_FEES: target,
      POSITION_STAKING_REWARDS: { ...target, id: "LP_STAKING:position=17", type: "LP_STAKING" },
      GNS_DELEGATION_REWARDS: { id: "GOV_PROTOCOL:token=t", type: "GOV_PROTOCOL", tokenPath: "t" },
      LAUNCHPAD_REWARDS: { id: "LAUNCH_DEPOSIT:project=p:deposit=4", type: "LAUNCH_DEPOSIT", projectId: "p", depositId: "4" },
    };
    const { get, repository } = repositoryReturning(payload(section, targets[section]));

    const result = await repository.getRewardsBySection("g1/a?&", section, "gno.land/r/a:b & c");
    expect(get).toHaveBeenCalledWith({
      url: `${path}?address=g1%2Fa%3F%26${supportsPool ? "&poolPath=gno.land%2Fr%2Fa%3Ab%20%26%20c" : ""}`,
    });
    expect(result.claimable.sections).toHaveLength(1);
    expect(result.claimable.sections[0].section).toBe(section);
    expect(result.claimable.sections[0].tokens[0]).toMatchObject({
      amount: "123456789012345678901234567890",
      decimals: 18,
      usdValue: "660.000000000000000001",
      usdCoverage: "PARTIAL",
      claimTargetIds: [targets[section].id],
    });
    expect(result.claimed.sections[0].tokens[0]).toMatchObject({
      usdValue: "3", usdCoverage: "UNKNOWN", claimTargetIds: [],
    });
    expect(result.claimTargets).toEqual([targets[section]]);
  });

  it("omits the optional pool parameter when no pool is selected", async () => {
    const { get, repository } = repositoryReturning(payload());
    await repository.getRewardsBySection("g1wallet", "SWAP_FEES");
    expect(get).toHaveBeenCalledWith({ url: "/positions/rewards/fees?address=g1wallet" });
  });

  it("retains unpriced rows rather than turning missing USD coverage into zero", async () => {
    const data = payload();
    data.claimable.usdValue = null;
    data.claimable.usdCoverage = "NONE";
    data.claimable.sections[0].usdValue = null;
    data.claimable.sections[0].usdCoverage = "NONE";
    data.claimable.sections[0].tokens[0].usdValue = null;
    data.claimable.sections[0].tokens[0].usdCoverage = "NONE";
    const { repository } = repositoryReturning(data);
    await expect(repository.getRewardsBySection("g1wallet", "SWAP_FEES")).resolves.toMatchObject({
      claimable: { usdValue: null, usdCoverage: "NONE", sections: [{ tokens: [{ usdValue: null, usdCoverage: "NONE" }] }] },
    });
  });

  it("allows zero claimable rows without claim targets", async () => {
    const data = payload();
    data.claimTargets = [];
    data.claimable.sections[0].tokens[0].amount = "000";
    data.claimable.sections[0].tokens[0].claimTargetIds = [];
    const { repository } = repositoryReturning(data);
    await expect(repository.getRewardsBySection("g1wallet", "SWAP_FEES")).resolves.toMatchObject({ claimTargets: [] });
  });

  it.each([
    ["a missing payload", () => undefined],
    ["a missing section", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, sections: [] } })],
    ["a duplicated section", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, sections: [...data.claimed.sections, ...data.claimed.sections] } })],
    ["the wrong section", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, sections: [{ ...data.claimed.sections[0], section: "LAUNCHPAD_REWARDS" }] } })],
    ["an unknown section", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, sections: [{ ...data.claimed.sections[0], section: "BONUS" }] } })],
    ["an unknown coverage", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, usdCoverage: "SOME" } })],
    ["a NONE total with a value", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, usdCoverage: "NONE" } })],
    ["a valued total without a value", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, usdValue: null } })],
    ["a non-decimal USD value", (data: RawPayload) => ({ ...data, claimed: { ...data.claimed, usdValue: "1e3" } })],
    ["a decimal token amount", (data: RawPayload) => { data.claimed.sections[0].tokens[0].amount = "1.5"; return data; }],
    ["a claimed target reference", (data: RawPayload) => { data.claimed.sections[0].tokens[0].claimTargetIds = [target.id]; return data; }],
    ["an invalid target amount", (data: RawPayload) => { data.claimTargets[0].tokenAmounts = [{ tokenPath: "t", amount: "1.5" }]; return data; }],
    ["a missing target amount", (data: RawPayload) => { data.claimTargets[0].tokenAmounts = []; return data; }],
    ["an unknown target reference", (data: RawPayload) => { data.claimable.sections[0].tokens[0].claimTargetIds = ["missing"]; return data; }],
    ["a missing positive-row reference", (data: RawPayload) => { data.claimable.sections[0].tokens[0].claimTargetIds = []; return data; }],
    ["an unreferenced target", (data: RawPayload) => { data.claimable.sections[0].tokens[0].amount = "0"; return data; }],
    ["a target without a position", (data: RawPayload) => { delete data.claimTargets[0].positionId; return data; }],
    ["a target from another section", (data: RawPayload) => { data.claimTargets[0].type = "GOV_EMISSION"; return data; }],
    ["an unknown target type", (data: RawPayload) => { data.claimTargets[0].type = "BRIBE"; return data; }],
    ["duplicate target IDs", (data: RawPayload) => { data.claimTargets.push(data.claimTargets[0]); return data; }],
  ] as [string, (data: RawPayload) => unknown][])("rejects %s instead of showing incorrect rewards", async (_, mutate) => {
    const { repository } = repositoryReturning(mutate(payload()));
    await expect(repository.getRewardsBySection("g1wallet", "SWAP_FEES")).rejects.toThrow("Invalid portfolio rewards response");
  });

  it.each([
    { id: "LAUNCH_PROTOCOL:token=t", type: "LAUNCH_PROTOCOL", tokenPath: "t" },
    { id: "LAUNCH_EMISSION", type: "LAUNCH_EMISSION" },
  ] satisfies RawTarget[])("accepts $type only in the delegation section", async launchTarget => {
    const { repository } = repositoryReturning(payload("GNS_DELEGATION_REWARDS", launchTarget));
    const { repository: oldRepository } = repositoryReturning(payload("LAUNCHPAD_REWARDS", launchTarget));
    await expect(repository.getRewardsBySection("g1wallet", "GNS_DELEGATION_REWARDS")).resolves.toMatchObject({
      claimTargets: [launchTarget],
    });
    await expect(oldRepository.getRewardsBySection("g1wallet", "LAUNCHPAD_REWARDS")).rejects.toThrow(
      "Invalid portfolio rewards response",
    );
  });

  it.each(["GOV_PROTOCOL", "LAUNCH_PROTOCOL"] as const)("requires a token path for %s", async type => {
    for (const tokenPath of [undefined, "", "   "]) {
      const { repository } = repositoryReturning(payload("GNS_DELEGATION_REWARDS", { id: type, type, tokenPath }));
      await expect(repository.getRewardsBySection("g1wallet", "GNS_DELEGATION_REWARDS")).rejects.toThrow(/token.?path/i);
    }
  });

  it("requires both project and deposit IDs for a launch deposit", async () => {
    const { repository } = repositoryReturning(payload("LAUNCHPAD_REWARDS", { id: "deposit", type: "LAUNCH_DEPOSIT", projectId: "p" }));
    await expect(repository.getRewardsBySection("g1wallet", "LAUNCHPAD_REWARDS")).rejects.toThrow("has no deposit");
  });
});
