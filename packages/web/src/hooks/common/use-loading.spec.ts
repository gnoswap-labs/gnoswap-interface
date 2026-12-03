import { renderHook } from "@testing-library/react";

import { useGetDashboardVolume } from "@query/dashboard";
import { useGetLaunchpadActiveProjects } from "@query/launchpad/use-get-launchpad-active-projects";
import { useGetPoolList } from "@query/pools";
import { useGetAllTokenPrices, useGetChainInfo, useGetTokens } from "@query/token";

import { useLoading } from "./use-loading";

jest.mock("@query/dashboard", () => ({
  useGetDashboardVolume: jest.fn(),
}));

jest.mock("@query/launchpad/use-get-launchpad-active-projects", () => ({
  useGetLaunchpadActiveProjects: jest.fn(),
}));

jest.mock("@query/pools", () => ({
  useGetPoolList: jest.fn(),
}));

jest.mock("@query/token", () => ({
  useGetChainInfo: jest.fn(),
  useGetTokens: jest.fn(),
  useGetAllTokenPrices: jest.fn(),
}));

const mockUseGetChainInfo = useGetChainInfo as jest.Mock;
const mockUseGetTokens = useGetTokens as jest.Mock;
const mockUseGetAllTokenPrices = useGetAllTokenPrices as jest.Mock;
const mockUseGetPoolList = useGetPoolList as jest.Mock;
const mockUseGetDashboardVolume = useGetDashboardVolume as jest.Mock;
const mockUseGetLaunchpadActiveProjects = useGetLaunchpadActiveProjects as jest.Mock;

describe("useLoading", () => {
  beforeEach(() => {
    mockUseGetChainInfo.mockReturnValue({ isFetched: false });
    mockUseGetTokens.mockReturnValue({ isFetched: false });
    mockUseGetAllTokenPrices.mockReturnValue({ isFetched: false });
    mockUseGetPoolList.mockReturnValue({ isFetched: false });
    mockUseGetDashboardVolume.mockReturnValue({ isFetched: false });
    mockUseGetLaunchpadActiveProjects.mockReturnValue({ isFetched: false });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("returns isLoading as false immediately without artificial delay while queries are pending", () => {
    const { result } = renderHook(() => useLoading());

    expect(result.current).toEqual({
      isLoading: false,
      isLoadingTokens: true,
      isLoadingPools: true,
      isLoadingTrendingTokens: true,
      isLoadingHighestAPRPools: true,
      isLoadingChainData: true,
      isLoadingDashboardStats: true,
      isLoadingLaunchpadProjectList: true,
    });
  });

  it("clears all loading flags immediately once underlying queries are fetched", () => {
    mockUseGetChainInfo.mockReturnValue({ isFetched: true });
    mockUseGetTokens.mockReturnValue({ isFetched: true });
    mockUseGetAllTokenPrices.mockReturnValue({ isFetched: true });
    mockUseGetPoolList.mockReturnValue({ isFetched: true });
    mockUseGetDashboardVolume.mockReturnValue({ isFetched: true });
    mockUseGetLaunchpadActiveProjects.mockReturnValue({ isFetched: true });

    const { result } = renderHook(() => useLoading());

    expect(result.current).toEqual({
      isLoading: false,
      isLoadingTokens: false,
      isLoadingPools: false,
      isLoadingTrendingTokens: false,
      isLoadingHighestAPRPools: false,
      isLoadingChainData: false,
      isLoadingDashboardStats: false,
      isLoadingLaunchpadProjectList: false,
    });
  });

  it("tracks composite token and trending token loading states accurately", () => {
    mockUseGetTokens.mockReturnValue({ isFetched: true });
    mockUseGetAllTokenPrices.mockReturnValue({ isFetched: false });
    mockUseGetChainInfo.mockReturnValue({ isFetched: true });

    const { result, rerender } = renderHook(() => useLoading());

    expect(result.current.isLoadingTokens).toBe(true);
    expect(result.current.isLoadingTrendingTokens).toBe(true);
    expect(result.current.isLoadingChainData).toBe(false);

    mockUseGetAllTokenPrices.mockReturnValue({ isFetched: true });
    mockUseGetChainInfo.mockReturnValue({ isFetched: false });
    rerender();

    expect(result.current.isLoadingTokens).toBe(false);
    expect(result.current.isLoadingTrendingTokens).toBe(true);
    expect(result.current.isLoadingChainData).toBe(true);

    mockUseGetChainInfo.mockReturnValue({ isFetched: true });
    rerender();

    expect(result.current.isLoadingTokens).toBe(false);
    expect(result.current.isLoadingTrendingTokens).toBe(false);
    expect(result.current.isLoadingChainData).toBe(false);
  });

  it("subscribes to useGetChainInfo only once without duplicate disabled query", () => {
    renderHook(() => useLoading());

    expect(mockUseGetChainInfo).toHaveBeenCalledTimes(1);
    expect(mockUseGetChainInfo).toHaveBeenCalledWith();
    expect(mockUseGetTokens).toHaveBeenCalledWith(true);
    expect(mockUseGetPoolList).toHaveBeenCalledWith({ enabled: false });
    expect(mockUseGetDashboardVolume).toHaveBeenCalledWith({ enabled: false });
    expect(mockUseGetLaunchpadActiveProjects).toHaveBeenCalledWith({ enabled: false });
  });
});
