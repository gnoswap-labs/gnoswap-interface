import { GovernanceOverviewResponse } from "@repositories/dashboard";
import { ExploreDashboardConverter } from "./explore-dashboard.converter";

describe("ExploreDashboardConverter", () => {
  it("retains raw supply digits through token conversion", () => {
    const converted = ExploreDashboardConverter.convertDashboardToken({
      gnsPrice: "1",
      gnotPrice: "1",
      gnsMaxSupply: "9007199254740993000000",
      gnsCirculatingSupply: "9007199254740993000000",
      gnsDailyBlockEmissions: "9007199254740993000000",
      gnsTotalStaked: "1",
      gnsBlockEmission: "0",
    });
    expect(converted.gnsMaxSupply).toBe("9007199254740993");
    expect(converted.gnsTotalStaked).toBe("0.000001");
  });

  it("accepts exact governance strings but does not invent digits from unsafe JSON numbers", () => {
    const base = { holders: 0, passedCount: 0, activeCount: 0, communityPool: 0 };
    const exact = ExploreDashboardConverter.convertGovernanceOverview({
      ...base,
      totalDelegated: "9007199254740993",
      xgnsTotalSupply: "9007199254740993",
    } as unknown as GovernanceOverviewResponse);
    expect(exact.xgnsTotalSupply).toBe("9007199254.740993");

    const unsafe = ExploreDashboardConverter.convertGovernanceOverview({
      ...base,
      totalDelegated: 9007199254740992,
      xgnsTotalSupply: 9007199254740992,
    });
    expect(unsafe.totalDelegated).toBeNull();
    expect(unsafe.xgnsTotalSupply).toBeNull();
  });
});
