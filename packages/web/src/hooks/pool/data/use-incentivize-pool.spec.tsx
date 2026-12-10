import { UseQueryResult } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";

import { PoolModel, initialPool } from "@models/pool/pool-model";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { PoolPage } from "@repositories/pool/pool-repository";

import { useIncentivizePool } from "./use-incentivize-pool";

jest.mock("@query/pools/use-get-pool-page", () => ({ useGetPoolPage: jest.fn() }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }) }));

const pool: PoolModel = {
  ...initialPool,
  id: "pool-path",
  poolPath: "pool-path",
  fee: "3000",
  tvl: "10",
  hasStakedPosition: true,
};

const queryResult = (data: PoolPage | undefined, isError = false) =>
  ({ data, isError, isSuccess: !!data && !isError, isFetched: true, isLoading: false, refetch: jest.fn() }) as unknown as UseQueryResult<PoolPage, Error>;

describe("useIncentivizePool", () => {
  it("preserves the account's staked indicator on the requested result page", () => {
    jest.mocked(useGetPoolPage).mockReturnValue(queryResult({ items: [pool], totalCount: 17 }));
    const params = { page: 2, limit: 8, address: "g1account", sortBy: "tvl" as const, sortDir: "desc" as const };
    const { result } = renderHook(() => useIncentivizePool(params));

    expect(useGetPoolPage).toHaveBeenCalledWith({ ...params, incentivized: true });
    expect(result.current.totalCount).toBe(17);
    expect(result.current.data[0]).toMatchObject({ poolId: "pool-path", hasStakedPosition: true });
  });

  it("reports an unavailable page as an error but keeps cached pools on refresh failure", () => {
    jest.mocked(useGetPoolPage).mockReturnValue(queryResult(undefined, true));
    const { result, rerender } = renderHook(() => useIncentivizePool({ page: 1, limit: 8 }));
    expect(result.current.isError).toBe(true);

    jest.mocked(useGetPoolPage).mockReturnValue(queryResult({ items: [pool], totalCount: 1 }, true));
    rerender();
    expect(result.current.isError).toBe(false);
    expect(result.current.totalCount).toBe(1);
    expect(result.current.data[0].poolId).toBe("pool-path");
  });

  it("retains only the last successful total for the same filters, not the previous page's rows", () => {
    const firstPage = { items: [pool], totalCount: 17 };
    jest.mocked(useGetPoolPage).mockReturnValue(queryResult(firstPage));
    const { result, rerender } = renderHook(
      ({ page, sortBy, address }) => useIncentivizePool({ page, limit: 8, sortBy, address }),
      { initialProps: { page: 1, sortBy: "tvl" as "tvl" | "stakingApr", address: "account-a" } },
    );

    jest.mocked(useGetPoolPage).mockReturnValue(queryResult(undefined, true));
    rerender({ page: 2, sortBy: "tvl", address: "account-a" });
    expect(result.current.totalCount).toBe(17);
    expect(result.current.data).toEqual([]);
    expect(result.current.isSuccess).toBe(false);

    jest.mocked(useGetPoolPage).mockReturnValue({
      ...queryResult(undefined),
      isLoading: true,
      isSuccess: false,
    } as UseQueryResult<PoolPage, Error>);
    rerender({ page: 2, sortBy: "tvl", address: "account-a" });
    expect(result.current.totalCount).toBe(17);
    expect(result.current.data).toEqual([]);

    rerender({ page: 1, sortBy: "stakingApr", address: "account-a" });
    expect(result.current.totalCount).toBe(0);
    rerender({ page: 1, sortBy: "tvl", address: "account-b" });
    expect(result.current.totalCount).toBe(0);

    jest.mocked(useGetPoolPage).mockReturnValue(queryResult({ items: [], totalCount: 3 }));
    rerender({ page: 2, sortBy: "tvl", address: "account-a" });
    expect(result.current.totalCount).toBe(3);
    expect(result.current.isSuccess).toBe(true);
  });
});
