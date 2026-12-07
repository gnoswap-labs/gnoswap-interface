import { useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useReferral } from "@hooks/common/use-referral";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolModel } from "@models/pool/pool-model";
import { TokenModel } from "@models/token/token-model";
import { useGetPoolCreationFee, useGetRPCPoolsBy } from "@query/pools";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { QUERY_KEY } from "@query/query-keys";
import { AddLiquidityRequest } from "@repositories/pool/request/add-liquidity-request";
import { CreatePoolRequest } from "@repositories/pool/request/create-pool-request";
import { checkGnotPath } from "@utils/common";
import { sortTokenPaths } from "@utils/sort-utils";
import { withTokenRouteMetadata } from "@utils/token-utils";

const PAIR_POOLS_PAGE_SIZE = 20;

interface Props {
  compareToken: TokenModel | null;
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  isReverted?: boolean;
}

export const usePool = ({ compareToken, tokenA, tokenB, isReverted = false }: Props) => {
  const { getNextReferralAddress } = useReferral();

  const { account } = useWallet();
  const { poolRepository } = useGnoswapContext();
  const tokenPath = tokenA ? tokenA.wrappedPath || checkGnotPath(tokenA.path) : undefined;
  const tokenPathB = tokenB ? tokenB.wrappedPath || checkGnotPath(tokenB.path) : undefined;
  const { data: poolPage, isLoading: isLoadingFirstPage } = useGetPoolPage(
    { page: 1, limit: PAIR_POOLS_PAGE_SIZE, tokenPath, tokenPathB },
    { enabled: !!tokenPath && !!tokenPathB },
  );
  const hasMorePoolPages = (poolPage?.totalCount ?? 0) > PAIR_POOLS_PAGE_SIZE;
  const { data: remainingPools, isLoading: isLoadingRemainingPools } = useQuery<PoolModel[], Error>({
    queryKey: [QUERY_KEY.pools, "pair", tokenPath, tokenPathB, poolPage?.totalCount],
    queryFn: async ({ signal }) => {
      const pools: PoolModel[] = [];
      let totalCount = poolPage!.totalCount;
      for (let page = 2; (page - 1) * PAIR_POOLS_PAGE_SIZE < totalCount; page++) {
        if (signal?.aborted) throw new Error("Pool pair request cancelled");
        const result = await poolRepository.getPoolPage({
          page,
          limit: PAIR_POOLS_PAGE_SIZE,
          tokenPath,
          tokenPathB,
        });
        if (result.items.length === 0 && (page - 1) * PAIR_POOLS_PAGE_SIZE < result.totalCount) {
          throw new Error("Incomplete pool pair page");
        }
        pools.push(...result.items);
        totalCount = result.totalCount;
      }
      return pools;
    },
    enabled: !!tokenPath && !!tokenPathB && hasMorePoolPages,
    refetchInterval: 5_000,
  });
  const isFetchedPools = !!poolPage && (!hasMorePoolPages || !!remainingPools);
  const loading = isLoadingFirstPage || (hasMorePoolPages && isLoadingRemainingPools);
  const { tokens, isFetched: isFetchedTokens } = useTokenData(true);
  const gnsToken = useMemo(() => tokens.find(token => token.path === GNS_TOKEN_PATH) ?? GNS_TOKEN, [tokens]);
  const { data: createPoolFee } = useGetPoolCreationFee();

  const allPoolPaths = useMemo(() => {
    if (!tokenA || !tokenB) {
      return [];
    }
    const tokenATokenPath = checkGnotPath(tokenA.path);
    const tokenBTokenPath = checkGnotPath(tokenB.path);
    const tokenPair = [tokenATokenPath, tokenBTokenPath].sort(sortTokenPaths);

    return [
      SwapFeeTierInfoMap.FEE_100,
      SwapFeeTierInfoMap.FEE_500,
      SwapFeeTierInfoMap.FEE_3000,
      SwapFeeTierInfoMap.FEE_10000,
    ].map(feeInfo => `${tokenPair[0]}:${tokenPair[1]}:${feeInfo.fee}`);
  }, [tokenA, tokenB]);

  const { data: rpcPools, isLoading: isLoadingRPCPools, refetch: refetchRPCPools } = useGetRPCPoolsBy(allPoolPaths);

  const feetierOfLiquidityMap: { [key in string]: number } | null = useMemo(() => {
    if (!rpcPools) {
      return null;
    }
    const feetierOfLiquidityMap: { [key in string]: number } = {};

    const totalLiquidities = rpcPools.map(info => info.liquidity).reduce((total, cur) => total + cur, 0n);
    for (const info of rpcPools) {
      const liquidityRate = totalLiquidities === 0n ? 0 : (Number(info.liquidity) * 100) / Number(totalLiquidities);
      const feeTier = info.fee;
      if (feeTier) {
        feetierOfLiquidityMap[`${feeTier}`] = liquidityRate;
      }
    }
    return feetierOfLiquidityMap;
  }, [rpcPools]);

  const currentPools = useMemo(() => {
    if (!tokenPath || !tokenPathB || !poolPage || (hasMorePoolPages && !remainingPools)) return [];
    return remainingPools ? [...poolPage.items, ...remainingPools] : poolPage.items;
  }, [tokenPath, tokenPathB, poolPage, hasMorePoolPages, remainingPools]);

  const getCurrentTokenPairAmount = useCallback(
    (tokenAAmount: string, tokenBAmount: string) => {
      if (!compareToken || !tokenA || !tokenB) {
        return null;
      }
      const ordered = compareToken.path === tokenA.path;
      if (ordered) {
        return {
          tokenA,
          tokenAAmount,
          tokenB,
          tokenBAmount,
        };
      }
      return {
        tokenA: tokenB,
        tokenAAmount: tokenBAmount,
        tokenB: tokenA,
        tokenBAmount: tokenAAmount,
      };
    },
    [compareToken, tokenA, tokenB],
  );

  const buildCreatePoolAction = async (
    request: CreatePoolRequest,
    poolRepository: ReturnType<typeof useGnoswapContext>["poolRepository"],
  ) => {
    try {
      return await poolRepository.createPool(request);
    } catch (e) {
      console.error(e);
      return null;
    }
  };

  const createPool = useCallback(
    async ({
      tokenAAmount,
      tokenBAmount,
      swapFeeTier,
      startPrice,
      minTick,
      maxTick,
      slippage,
    }: {
      tokenAAmount: string;
      tokenBAmount: string;
      swapFeeTier: SwapFeeTierType;
      startPrice: string;
      minTick: number;
      maxTick: number;
      slippage: number;
    }) => {
      if (!tokenA || !tokenB || !account || createPoolFee === undefined || !isFetchedTokens) {
        return null;
      }
      const currentTokenData = getCurrentTokenPairAmount(tokenAAmount, tokenBAmount);
      if (!currentTokenData) {
        return null;
      }

      const currentReferralAddress = getNextReferralAddress();

      const request: CreatePoolRequest = {
        tokenA: withTokenRouteMetadata(currentTokenData.tokenA, tokens),
        tokenB: withTokenRouteMetadata(currentTokenData.tokenB, tokens),
        gnsToken,
        tokenAAmount: currentTokenData.tokenAAmount,
        tokenBAmount: currentTokenData.tokenBAmount,
        feeTier: swapFeeTier,
        startPrice,
        minTick,
        maxTick,
        slippage,
        caller: account.address,
        createPoolFee,
        referrerAddress: currentReferralAddress,
      };

      return buildCreatePoolAction(request, poolRepository);
    },
    [
      tokenA,
      tokenB,
      account,
      getCurrentTokenPairAmount,
      poolRepository,
      getNextReferralAddress,
      createPoolFee,
      gnsToken,
      tokens,
      isFetchedTokens,
    ],
  );

  const buildAddLiquidityAction = async (
    request: AddLiquidityRequest,
    poolRepository: ReturnType<typeof useGnoswapContext>["poolRepository"],
  ) => {
    try {
      return await poolRepository.addLiquidity(request);
    } catch (e) {
      console.error(e);
      return null;
    }
  };

  const addLiquidity = useCallback(
    async ({
      tokenAAmount,
      tokenBAmount,
      swapFeeTier,
      minTick,
      maxTick,
      slippage,
    }: {
      tokenAAmount: string;
      tokenBAmount: string;
      swapFeeTier: SwapFeeTierType;
      minTick: number;
      maxTick: number;
      slippage: number;
    }) => {
      if (!tokenA || !tokenB || !account || !isFetchedTokens) {
        return null;
      }
      const currentTokenData = getCurrentTokenPairAmount(tokenAAmount, tokenBAmount);
      if (!currentTokenData) {
        return null;
      }

      const currentReferralAddress = getNextReferralAddress();

      const request: AddLiquidityRequest = {
        tokenA: withTokenRouteMetadata(currentTokenData.tokenA, tokens),
        tokenB: withTokenRouteMetadata(currentTokenData.tokenB, tokens),
        tokenAAmount: currentTokenData.tokenAAmount,
        tokenBAmount: currentTokenData.tokenBAmount,
        feeTier: swapFeeTier,
        minTick,
        maxTick,
        slippage: Number(slippage),
        caller: account.address,
        referrerAddress: currentReferralAddress,
      };

      return buildAddLiquidityAction(request, poolRepository);
    },
    [
      tokenA,
      tokenB,
      account,
      getCurrentTokenPairAmount,
      poolRepository,
      getNextReferralAddress,
      isFetchedTokens,
      tokens,
    ],
  );

  useEffect(() => {
    if (!tokenA || !tokenB || isReverted) {
      return;
    }
    refetchRPCPools();
  }, [tokenA, tokenB, isReverted, refetchRPCPools]);

  return {
    fetching: isLoadingRPCPools,
    pools: currentPools,
    feetierOfLiquidityMap: feetierOfLiquidityMap || {},
    createPool,
    addLiquidity,
    isFetchedPools,
    isFetchingPools: !!tokenPath && !!tokenPathB && loading,
  };
};
