import axios from "axios";
import { useQueries } from "@tanstack/react-query";
import { useAtom } from "jotai";
import React, { useMemo } from "react";

import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { QUERY_KEY } from "@query/query-keys";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { SwapState } from "@states/index";
import { formatOtherPrice } from "@utils/new-number-utils";
import { sortTokenPaths } from "@utils/sort-utils";

import SwapLiquidity, { dummyLiquidityList } from "../../components/swap-liquidity/SwapLiquidity";

const SwapLiquidityContainer: React.FC = () => {
  const [swapValue] = useAtom(SwapState.swap);
  const { poolRepository } = useGnoswapContext();
  const { wugnotPath, gnot, getGnotPath } = useGnotToGnot();
  const { tokenA, tokenB } = swapValue;
  const tokenPaths = useMemo(() => {
    if (!tokenA || !tokenB) return null;
    const tokenAPath = tokenA.path === "ugnot" ? wugnotPath : tokenA.wrappedPath || tokenA.path;
    const tokenBPath = tokenB.path === "ugnot" ? wugnotPath : tokenB.wrappedPath || tokenB.path;
    if (tokenAPath === tokenBPath) return null;
    return [tokenAPath, tokenBPath].sort(sortTokenPaths);
  }, [tokenA, tokenB, wugnotPath]);
  const { data: poolPage, isLoading: isLoadingPage, isError: isPageError } = useGetPoolPage(
    { page: 1, limit: dummyLiquidityList.length, tokenPath: tokenPaths?.[0], tokenPathB: tokenPaths?.[1] },
    { enabled: !!tokenPaths },
  );
  // If the pair has more rows than the supported tiers, resolve those tiers by
  // path instead of assuming that the first page includes every one of them.
  const useDetails = !!tokenPaths && (poolPage?.totalCount ?? 0) > dummyLiquidityList.length;
  const poolQueries = useQueries({
    queries: useDetails
      ? dummyLiquidityList.map(item => {
          const path = `${tokenPaths[0]}:${tokenPaths[1]}:${Number(item.feeTier) * 10000}`;
          return {
            queryKey: [QUERY_KEY.poolDetail, path],
            queryFn: () => poolRepository.getPoolDetailByPoolPath(path),
            retry: false,
            refetchInterval: 5_000,
          };
        })
      : [],
  });
  const isLoading = isLoadingPage || poolQueries.some(query => query.isLoading);
  const hasPoolLookupError =
    (isPageError && !poolPage) ||
    poolQueries.some(
      query => query.isError && !query.data && (!axios.isAxiosError(query.error) || query.error.response?.status !== 404),
    );
  const router = useRouter();

  const createPool = () => {
    router.movePage("EARN_ADD", {
      tokenA: tokenA?.path as string,
      tokenB: tokenB?.path as string,
    });
  };

  const tokenAData = useMemo(() => {
    if (!tokenA) return null;
    return {
      ...tokenA,
      path: getGnotPath(tokenA).path,
      name: getGnotPath(tokenA).name,
      symbol: getGnotPath(tokenA).symbol,
      displaySymbol: getGnotPath(tokenA).displaySymbol,
      logoURI: getGnotPath(tokenA).logoURI,
    };
  }, [tokenA, gnot]);

  const tokenBData = useMemo(() => {
    if (!tokenB) return null;
    return {
      ...tokenB,
      path: getGnotPath(tokenB).path,
      name: getGnotPath(tokenB).name,
      symbol: getGnotPath(tokenB).symbol,
      displaySymbol: getGnotPath(tokenB).displaySymbol,
      logoURI: getGnotPath(tokenB).logoURI,
    };
  }, [tokenB, gnot]);

  const checkDoubleGnot =
    (tokenAData?.path === "ugnot" && tokenBData?.path === "ugnot") ||
    (tokenBData?.path === "ugnot" && tokenAData?.path === "ugnot");

  if (!tokenPaths || !tokenAData || !tokenBData || isLoading || hasPoolLookupError || checkDoubleGnot) return null;

  let hasLiquidity = false;
  const liquidityList = dummyLiquidityList.map(item => {
    const fee = Number(item.feeTier) * 10000;
    const pool = useDetails
      ? poolQueries.find(query => Number(query.data?.fee) === fee)?.data
      : poolPage?.items.find(candidate => Number(candidate.fee) === fee);
    if (!pool) return item;
    hasLiquidity = true;
    return {
      ...item,
      volume: formatOtherPrice(pool.volume24h),
      liquidity: formatOtherPrice(pool.tvl),
      apr: (pool.apr ?? "").toString(),
      active: true,
      id: pool.id,
    };
  });

  return (
    <SwapLiquidity
      liquiditys={hasLiquidity ? liquidityList : []}
      tokenA={tokenAData}
      tokenB={tokenBData}
      createPool={createPool}
    />
  );
};

export default SwapLiquidityContainer;
