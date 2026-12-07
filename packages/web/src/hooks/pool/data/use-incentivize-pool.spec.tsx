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
  ({ data, isError, isFetched: true, isLoading: false, refetch: jest.fn() }) as unknown as UseQueryResult<PoolPage, Error>;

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
    expect(result.current.data[0].poolId).toBe("pool-path");
  });
});
