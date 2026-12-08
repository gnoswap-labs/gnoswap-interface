import { NetworkClient } from "@common/clients/network-client";

import { PortfolioRepositoryImpl } from "./portfolio-repository-impl";

const section = (name: string, tokens: unknown[] = [], usdValue: string | null = "0", usdCoverage = "COMPLETE") => ({
  section: name,
  usdValue,
  usdCoverage,
  tokens,
});

const bucket = (sections: unknown[], usdValue: string | null = "0", usdCoverage = "COMPLETE") => ({
  usdValue,
  usdCoverage,
  sections,
});

const emptySections = () => [
  section("SWAP_FEES"),
  section("POSITION_STAKING_REWARDS"),
  section("GNS_DELEGATION_REWARDS"),
  section("LAUNCHPAD_REWARDS"),
];

const stakingTarget = {
  id: "LP_STAKING:position=17", type: "LP_STAKING", positionId: "17",
  tokenAmounts: [{ tokenPath: "gno.land/r/gns", amount: "1320000000" }],
};
const depositTarget = {
  id: "LAUNCH_DEPOSIT:project=p:deposit=4",
  type: "LAUNCH_DEPOSIT",
  projectId: "p",
  depositId: "4",
};

const payload = () => ({
  claimable: bucket(
    [
      section(
        "LAUNCHPAD_REWARDS",
        [
          {
            tokenPath: "gno.land/r/bubble",
            amount: "123456789012345678901234567890",
            decimals: 18,
            usdValue: null,
            usdCoverage: "NONE",
            claimTargetIds: [depositTarget.id],
          },
        ],
        null,
        "NONE",
      ),
      section("SWAP_FEES"),
      section("GNS_DELEGATION_REWARDS"),
      section(
        "POSITION_STAKING_REWARDS",
        [
          {
            tokenPath: "gno.land/r/gns",
            amount: "1320000000",
            decimals: 6,
            usdValue: "660.000000000000000001",
            usdCoverage: "COMPLETE",
            claimTargetIds: [stakingTarget.id],
          },
        ],
        "660.000000000000000001",
      ),
    ],
    "660.000000000000000001",
    "PARTIAL",
  ),
  claimed: bucket(
    [
      section(
        "SWAP_FEES",
        [{ tokenPath: "gno.land/r/usdc", amount: "7", decimals: 6, usdValue: "3", usdCoverage: "UNKNOWN" }],
        "3",
        "UNKNOWN",
      ),
      section("POSITION_STAKING_REWARDS"),
      section("GNS_DELEGATION_REWARDS"),
      section("LAUNCHPAD_REWARDS"),
    ],
    "3",
    "UNKNOWN",
  ),
  claimTargets: [depositTarget, stakingTarget],
});

type Payload = ReturnType<typeof payload>;

const repositoryReturning = (data: unknown) => {
  const get = jest.fn().mockResolvedValue({ status: 200, data: { message: "OK", data } });
  return { get, repository: new PortfolioRepositoryImpl({ get } as unknown as NetworkClient) };
};

describe("PortfolioRepositoryImpl.getRewardsByAddress", () => {
  it("requests the wallet rewards and keeps exact amounts, values, coverage, and target identity", async () => {
    const { get, repository } = repositoryReturning(payload());

    const rewards = await repository.getRewardsByAddress("g1wallet");

    expect(get).toHaveBeenCalledWith({ url: "/users/g1wallet/rewards" });
    expect(rewards.claimable.sections.map(item => item.section)).toEqual([
      "SWAP_FEES",
      "POSITION_STAKING_REWARDS",
      "GNS_DELEGATION_REWARDS",
      "LAUNCHPAD_REWARDS",
    ]);
    expect(rewards.claimable).toMatchObject({ usdValue: "660.000000000000000001", usdCoverage: "PARTIAL" });
    expect(rewards.claimable.sections[1].tokens[0]).toEqual({
      tokenPath: "gno.land/r/gns",
      amount: "1320000000",
      decimals: 6,
      usdValue: "660.000000000000000001",
      usdCoverage: "COMPLETE",
      claimTargetIds: [stakingTarget.id],
    });
    expect(rewards.claimable.sections[3]).toMatchObject({ usdValue: null, usdCoverage: "NONE" });
    expect(rewards.claimable.sections[3].tokens[0].amount).toBe("123456789012345678901234567890");
    expect(rewards.claimable.sections[0]).toEqual({
      section: "SWAP_FEES",
      usdValue: "0",
      usdCoverage: "COMPLETE",
      tokens: [],
    });
    expect(rewards.claimed.sections[0].tokens[0]).toMatchObject({
      usdValue: "3",
      usdCoverage: "UNKNOWN",
      claimTargetIds: [],
    });
    expect(rewards.claimTargets).toEqual([depositTarget, stakingTarget]);
  });

  it("encodes the address path segment", async () => {
    const { get, repository } = repositoryReturning(payload());
    await repository.getRewardsByAddress("g1/../x");
    expect(get).toHaveBeenCalledWith({ url: "/users/g1%2F..%2Fx/rewards" });
  });

  it.each(["GOV_PROTOCOL", "LAUNCH_PROTOCOL"])("accepts a referenced %s target with a token path", async type => {
    const data = payload();
    const target = { id: type, type, tokenPath: "gno.land/r/token.TOKEN" };
    data.claimable.sections[1] = section("SWAP_FEES", [{
      tokenPath: target.tokenPath, amount: "1", decimals: 6, usdValue: "1", usdCoverage: "COMPLETE",
      claimTargetIds: [target.id],
    }]);
    const { repository } = repositoryReturning({ ...data, claimTargets: [...data.claimTargets, target] });
    await expect(repository.getRewardsByAddress("g1wallet")).resolves.toMatchObject({
      claimTargets: expect.arrayContaining([target]),
    });
  });

  it("accepts a zero claimable row without references and claimed rows without references", async () => {
    const data = payload();
    data.claimable.sections[1] = section("SWAP_FEES", [{
      tokenPath: "zero", amount: "000", decimals: 6, usdValue: "0", usdCoverage: "COMPLETE", claimTargetIds: [],
    }]);
    const { repository } = repositoryReturning(data);
    await expect(repository.getRewardsByAddress("g1wallet")).resolves.toMatchObject({
      claimable: { sections: expect.arrayContaining([expect.objectContaining({
        section: "SWAP_FEES", tokens: expect.arrayContaining([expect.objectContaining({ tokenPath: "zero" })]),
      })]) },
    });
  });

  it.each(["GOV_PROTOCOL", "LAUNCH_PROTOCOL"])("rejects %s targets with missing or empty token paths", async type => {
    for (const tokenPath of [undefined, "", "   "]) {
      const data = payload();
      const target = { id: "protocol", type, tokenPath };
      const { repository } = repositoryReturning({ ...data, claimTargets: [...data.claimTargets, target] });
      await expect(repository.getRewardsByAddress("g1wallet")).rejects.toThrow(/token.?path/i);
    }
  });

  it.each([undefined, []])("rejects a positive claimable row with missing or empty references", async claimTargetIds => {
    const data = payload();
    const row = { tokenPath: "orphan-row", amount: "0001", decimals: 6, usdValue: "1", usdCoverage: "COMPLETE", claimTargetIds };
    data.claimable.sections[1] = section("SWAP_FEES", [row]);
    const { repository } = repositoryReturning(data);
    await expect(repository.getRewardsByAddress("g1wallet")).rejects.toThrow("has no claim targets");
  });

  it("rejects targets not referenced by any positive claimable row", async () => {
    const data = payload();
    const target = { id: "unreferenced", type: "GOV_EMISSION" };
    data.claimable.sections[1] = section("SWAP_FEES", [{
      tokenPath: "zero", amount: "0", decimals: 6, usdValue: "0", usdCoverage: "COMPLETE", claimTargetIds: [target.id],
    }]);
    const { repository } = repositoryReturning({ ...data, claimTargets: [...data.claimTargets, target] });
    await expect(repository.getRewardsByAddress("g1wallet")).rejects.toThrow("unreferenced claim target");
  });

  it.each([
    ["a missing payload", () => undefined],
    ["a missing section", (data: Payload) => ({ ...data, claimed: bucket(emptySections().slice(1)) })],
    [
      "a duplicated section",
      (data: Payload) => ({
        ...data,
        claimed: bucket([...emptySections().slice(0, 3), section("SWAP_FEES")]),
      }),
    ],
    ["an unknown section", (data: Payload) => ({ ...data, claimed: bucket([...emptySections(), section("BONUS")]) })],
    ["an unknown coverage", (data: Payload) => ({ ...data, claimed: bucket(emptySections(), "0", "SOME") })],
    ["a NONE total with a value", (data: Payload) => ({ ...data, claimed: bucket(emptySections(), "0", "NONE") })],
    [
      "a valued total without a value",
      (data: Payload) => ({ ...data, claimed: bucket(emptySections(), null, "COMPLETE") }),
    ],
    ["a non-decimal USD value", (data: Payload) => ({ ...data, claimed: bucket(emptySections(), "1e3", "COMPLETE") })],
    [
      "a decimal token amount",
      (data: Payload) => ({
        ...data,
        claimed: bucket([
          section(
            "SWAP_FEES",
            [{ tokenPath: "t", amount: "1.5", decimals: 6, usdValue: "1", usdCoverage: "COMPLETE" }],
            "1",
          ),
          ...emptySections().slice(1),
        ]),
      }),
    ],
    [
      "claimed rewards that reference a claim target",
      (data: Payload) => ({
        ...data,
        claimed: bucket([
          section(
            "SWAP_FEES",
            [
              {
                tokenPath: "t",
                amount: "1",
                decimals: 6,
                usdValue: "1",
                usdCoverage: "COMPLETE",
                claimTargetIds: [stakingTarget.id],
              },
            ],
            "1",
          ),
          ...emptySections().slice(1),
        ]),
      }),
    ],
    [
      "an invalid target token amount",
      (data: Payload) => ({
        ...data,
        claimTargets: [depositTarget, { ...stakingTarget, tokenAmounts: [{ tokenPath: "gno.land/r/gns", amount: "1.5" }] }],
      }),
    ],
    ...(["LP_FEE", "LP_STAKING"] as const).flatMap((type): [string, (data: Payload) => unknown][] => [
      [`${type} without token amounts`, (data: Payload) => ({
        ...data, claimTargets: [depositTarget, { id: stakingTarget.id, type, positionId: "17" }],
      })],
      [`${type} with empty token amounts`, (data: Payload) => ({
        ...data, claimTargets: [depositTarget, { ...stakingTarget, type, tokenAmounts: [] }],
      })],
    ]),
    ["a row that references an unknown claim target", (data: Payload) => ({ ...data, claimTargets: [depositTarget] })],
    [
      "a position claim target without a position",
      (data: Payload) => ({
        ...data,
        claimTargets: [depositTarget, { id: stakingTarget.id, type: "LP_STAKING" }],
      }),
    ],
    [
      "a deposit claim target without a deposit",
      (data: Payload) => ({
        ...data,
        claimTargets: [{ id: depositTarget.id, type: "LAUNCH_DEPOSIT", projectId: "p" }, stakingTarget],
      }),
    ],
    [
      "an unknown claim target type",
      (data: Payload) => ({ ...data, claimTargets: [...data.claimTargets, { id: "x", type: "BRIBE" }] }),
    ],
    [
      "duplicated claim target IDs",
      (data: Payload) => ({ ...data, claimTargets: [...data.claimTargets, stakingTarget] }),
    ],
  ])("rejects %s instead of showing wrong rewards", async (_, mutate) => {
    const { repository } = repositoryReturning(mutate(payload()));
    await expect(repository.getRewardsByAddress("g1wallet")).rejects.toThrow("Invalid portfolio rewards response");
  });
});
