import { render } from "@testing-library/react";
import DashboardInfoContainer from "./DashboardInfoContainer";

const mockDashboardInfo = jest.fn();
const mockTokenData = {
  gnsPrice: "1",
  gnotPrice: "1",
  gnsMaxSupply: "9007199254740993000000",
  gnsCirculatingSupply: "9007199254740993000000",
  gnsDailyBlockEmissions: "9007199254740993000000",
  gnsTotalStaked: "9007199254740993000000",
  gnsBlockEmission: "0",
};

jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ breakpoint: "WEB" }) }));
jest.mock("@query/dashboard", () => ({
  useGetDashboardToken: () => ({ data: mockTokenData, isFetched: true }),
  useGetDashboardGovernanceOverview: () => ({ data: null, isFetched: true }),
}));
jest.mock("../../components/dashboard-info/DashboardInfo", () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockDashboardInfo(props);
    return null;
  },
}));

describe("DashboardInfoContainer", () => {
  it("calculates emission distribution from the exact supply string", () => {
    render(<DashboardInfoContainer />);
    const info = mockDashboardInfo.mock.calls[0][0].supplyOverviewInfo;
    expect(info.progressBar).toBe("100%");
    expect(info.stakingRatio).toBe("100.000%");
    expect(info.totalSupply).toContain("9,007,199,254,740,993");
    expect(info.dailyBlockEmissionsInfo).toEqual({
      liquidityStaking: "6,755,399,441,055,744",
      devOps: "1,801,439,850,948,198",
      community: "450,359,962,737,049",
    });
  });
});
