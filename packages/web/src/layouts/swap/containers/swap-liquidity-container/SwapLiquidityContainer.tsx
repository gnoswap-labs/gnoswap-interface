import { useAtom } from "jotai";
import React, { useMemo } from "react";

import useRouter from "@hooks/common/use-custom-router";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { SwapState } from "@states/index";
import { formatOtherPrice } from "@utils/new-number-utils";
import { sortTokenPaths } from "@utils/sort-utils";

import SwapLiquidity, { dummyLiquidityList } from "../../components/swap-liquidity/SwapLiquidity";

const SwapLiquidityContainer: React.FC = () => {
  const [swapValue] = useAtom(SwapState.swap);
  const { wugnotPath, gnot, getGnotPath } = useGnotToGnot();
  const { tokenA, tokenB } = swapValue;
  const tokenPaths = useMemo(() => {
    if (!tokenA || !tokenB) return null;
    const tokenAPath = tokenA.path === "ugnot" ? wugnotPath : tokenA.wrappedPath || tokenA.path;
    const tokenBPath = tokenB.path === "ugnot" ? wugnotPath : tokenB.wrappedPath || tokenB.path;
    if (tokenAPath === tokenBPath) return null;
    return [tokenAPath, tokenBPath].sort(sortTokenPaths);
  }, [tokenA, tokenB, wugnotPath]);
  const { data: poolPage, isLoading, isError: isPageError } = useGetPoolPage(
    { page: 1, limit: dummyLiquidityList.length, tokenPath: tokenPaths?.[0], tokenPathB: tokenPaths?.[1] },
    { enabled: !!tokenPaths },
  );
  const hasPoolLookupError = isPageError && !poolPage;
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
    const pool = poolPage?.items.find(candidate => Number(candidate.fee) === fee);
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
