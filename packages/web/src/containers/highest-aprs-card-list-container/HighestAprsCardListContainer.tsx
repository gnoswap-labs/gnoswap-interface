import React, { useCallback, useMemo } from "react";

import HighestAprsCardList from "@components/home/highest-aprs-card-list/HighestAprsCardList";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";

const HighestAprsCardListContainer: React.FC = () => {
  const router = useCustomRouter();
  const { breakpoint } = useWindowSize();
  const { getGnotPath } = useGnotToGnot();
  const { data, isLoading } = useGetPoolPage({
    page: 1,
    limit: 3,
    minTvl: 0.01,
    sortBy: "apr",
    sortDir: "desc",
  });
  const highestAPRs = useMemo(
    () =>
      (data?.items ?? []).map(pool => {
        const tokenA = getGnotPath(pool.tokenA);
        const tokenB = getGnotPath(pool.tokenB);
        return {
          pool: {
            ...pool,
            tokenA: {
              ...pool.tokenA,
              symbol: tokenA.symbol,
              displaySymbol: tokenA.displaySymbol,
              logoURI: tokenA.logoURI,
              name: tokenA.name,
            },
            tokenB: {
              ...pool.tokenB,
              symbol: tokenB.symbol,
              displaySymbol: tokenB.displaySymbol,
              logoURI: tokenB.logoURI,
              name: tokenB.name,
            },
          },
          upDown: "none" as const,
          apr: pool.apr,
        };
      }),
    [data?.items, getGnotPath],
  );

  const onClickItem = useCallback((path: string) => {
    router.movePageWithPoolPath("POOL", path);
  }, []);

  return (
    <HighestAprsCardList
      list={highestAPRs}
      device={breakpoint}
      onClickItem={onClickItem}
      loading={isLoading}
    />
  );
};

export default HighestAprsCardListContainer;
