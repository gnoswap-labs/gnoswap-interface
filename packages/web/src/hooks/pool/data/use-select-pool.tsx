import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import { useRouter } from "next/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { GNOT_TOKEN } from "@common/values/token-constant";
import {
  LIQUIDITY_GRAPH_BIN_COUNT,
  LIQUIDITY_GRAPH_INITIAL_ZOOM_LEVEL,
  LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES,
} from "@constants/graph.constant";
import { SwapFeeTierInfoMap, SwapFeeTierMaxPriceRangeMap, SwapFeeTierType } from "@constants/option.constant";
import { MAX_TICK, MIN_TICK } from "@constants/swap.constant";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useLoading } from "@hooks/common/use-loading";
import { PoolLiquiditySegmentModel } from "@models/pool/pool-liquidity-model";
import { isNativeToken, TokenModel } from "@models/token/token-model";
import { useGetPoolFromDb, useGetPoolLiquidity, useGetPoolSqrtPriceX96, useGetPoolTickSpacing } from "@query/pools";
import { EarnState } from "@states/index";
import { checkGnotPath, encryptId } from "@utils/common";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { invertSqrtPriceX96, isValidCurrentPrice } from "@utils/pool-utils";
import { calculateEstimatedAPR } from "@utils/pool-apr-utils";
import { getReadyPoolState } from "@utils/pool-state-utils";
import { sortTokenPaths } from "@utils/sort-utils";
import {
  feeBoostRateByPrices,
  getDepositAmountsByAmountA,
  isEndTickBy,
  priceToNearTick,
  priceToTick,
  tickToPrice,
} from "@utils/swap-utils";
import { makeDisplayTokenAmountString } from "@utils/token-utils";
import { usePoolLiquiditySegmentsByPath } from "./use-pool-liquidity-segments-by-path";

type RenderState = "NONE" | "CREATE" | "LOADING" | "DONE";

interface Props {
  tokenA: TokenModel | null;
  tokenB: TokenModel | null;
  feeTier: SwapFeeTierType | null;
  isCreate?: boolean;
  startPrice?: number | null;
  startTick?: number | null;
  defaultPriceRange?: [number | null, number | null];
  options?: {
    tickLower: number;
    tickUpper: number;
  } | null;
}

export interface SelectPool {
  liquiditySegments: PoolLiquiditySegmentModel[];
  poolPath: string | null;
  isCreate: boolean;
  renderState: (isIgnoreDefaultLoading?: boolean) => RenderState;
  startPrice: number | null;
  startTick?: number | null;
  feeTier: SwapFeeTierType | null;
  tickSpacing: number;
  minPosition: number | null;
  setMinPosition: (position: number | null) => void;
  maxPosition: number | null;
  setMaxPosition: (position: number | null) => void;
  compareToken: TokenModel | null;
  setCompareToken: (token: TokenModel | null) => void;
  currentPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  depositRatio: number | null;
  depositAvailability?: { base: boolean; quote: boolean } | null;
  feeBoost: string | null;
  feeApr: string | null;
  estimatedAPR: number | null;
  increaseMinTick: () => void;
  decreaseMinTick: () => void;
  increaseMaxTick: () => void;
  decreaseMaxTick: () => void;
  selectedFullRange: boolean;
  setFullRange: (fullRange: boolean) => void;
  selectFullRange: () => void;
  resetRange: () => void;
  focusPosition: number;
  setFocusPosition: (position: number) => void;
  zoomLevel: number;
  zoomIn: () => void;
  zoomOut: () => void;
  liquidityOfTickPoints: [number, number][];
  setInteractionType: (type: "NONE" | "INTERACTION" | "TICK_UPDATE" | "FINISH") => void;
  isChangeMinMax: boolean;
  isOrderedPrice: boolean;
  setIsChangeMinMax: (value: boolean) => void;
  isLoading: boolean;
}

export const useSelectPool = ({
  tokenA,
  tokenB,
  feeTier,
  isCreate = false,
  startPrice = null,
  startTick = null,
  defaultPriceRange = [null, null],
  options,
}: Props) => {
  const router = useRouter();
  const priceRangeRef = useRef<[number | null, number | null]>([...defaultPriceRange]);

  // Global state
  const [currentPoolPath, setCurrentPoolPath] = useAtom(EarnState.currentPoolPath);
  const [, setPoolInfoQuery] = useAtom(EarnState.poolInfoQuery);
  const [, setGlobalCompareToken] = useAtom(EarnState.currentCompareToken);

  // Local state
  const [fullRange, setFullRange] = useState(false);
  const [focusPosition, setFocusPosition] = useState<number>(0);
  const [zoomLevel, setZoomLevel] = useState<number>(LIQUIDITY_GRAPH_INITIAL_ZOOM_LEVEL);
  const [minPosition, setMinPosition] = useState<number | null>(null);
  const [maxPosition, setMaxPosition] = useState<number | null>(null);
  const [compareToken, setCompareToken] = useState<TokenModel | null>(tokenA);
  const [latestPoolPath, setLatestPoolPath] = useState<string | null>(null);
  const [interactionType, setInteractionType] = useState<"NONE" | "INTERACTION" | "TICK_UPDATE" | "FINISH">("NONE");
  const [isChangeMinMax, setIsChangeMinMax] = useState<boolean>(false);

  const { isLoading } = useLoading();

  const tokenPair = useMemo(() => {
    if (!tokenA || !tokenB) return null;
    return [checkGnotPath(tokenA.path), checkGnotPath(tokenB.path)].sort(sortTokenPaths);
  }, [tokenA, tokenB]);

  const isReverse = useMemo(() => {
    return (
      tokenPair?.findIndex(path => {
        if (compareToken) {
          return isNativeToken(compareToken) || compareToken.path === GNOT_TOKEN.path
            ? compareToken.wrappedPath === path
            : compareToken.path === path;
        }
        return false;
      }) === 1
    );
  }, [compareToken, tokenPair]);

  const calculatedPoolPath = useMemo(() => {
    if (!tokenPair || !feeTier) {
      return null;
    }

    return [...tokenPair, SwapFeeTierInfoMap[feeTier].fee].join(":");
  }, [tokenPair, feeTier]);

  const convertPath = useMemo(() => (calculatedPoolPath ? encryptId(calculatedPoolPath) : null), [calculatedPoolPath]);

  const orderedSegmentTokens = useMemo(() => {
    if (!tokenA || !tokenB) {
      return null;
    }

    return [tokenA, tokenB]
      .map(token => ({ ...token, path: checkGnotPath(token.path) }))
      .sort((left, right) => sortTokenPaths(left.path, right.path));
  }, [tokenA, tokenB]);

  const swapFeeTierMaxPriceRangeMap = useMemo(() => {
    return SwapFeeTierMaxPriceRangeMap[feeTier || "NONE"];
  }, [feeTier]);

  const shouldRefetch = ["/earn/pool/add", "/earn/add"].includes(router.pathname);

  const queryClient = useQueryClient();
  const { currentChainId } = useGnoswapContext();
  const poolFromDbQuery = useGetPoolFromDb(convertPath, {
    enabled: !!convertPath && !isCreate,
    refetchInterval: shouldRefetch ? 5_000 : false,
  });
  const { data: rawPoolFromDb } = poolFromDbQuery;

  const liquidityQuery = useGetPoolLiquidity(calculatedPoolPath, {
    enabled: !!calculatedPoolPath && !isCreate,
    refetchInterval: shouldRefetch ? 5_000 : false,
  });
  const { data: rawLiquidity } = liquidityQuery;

  const { data: tickSpacing, isLoading: isLoadingTickSpacing } = useGetPoolTickSpacing(calculatedPoolPath, {
    enabled: !!calculatedPoolPath,
    fallbackFeeTier: feeTier,
  });

  const sqrtPriceQuery = useGetPoolSqrtPriceX96(calculatedPoolPath, {
    enabled: !!calculatedPoolPath && !isCreate,
    refetchInterval: shouldRefetch ? 5_000 : false,
  });
  const { data: rawSqrtPriceX96 } = sqrtPriceQuery;
  const poolStateReady = isCreate || getReadyPoolState(queryClient, calculatedPoolPath, currentChainId) !== null;
  const poolFromDb = poolStateReady ? rawPoolFromDb : undefined;
  const liquidity = poolStateReady ? rawLiquidity : undefined;
  const sqrtPriceX96 = poolStateReady ? rawSqrtPriceX96 : undefined;
  const poolQueries = [poolFromDbQuery, liquidityQuery, sqrtPriceQuery];
  const poolQueriesSettled = poolQueries.every(query => query.isFetched && !query.isFetching);
  const hasPoolStateError =
    !isCreate && (poolQueries.some(query => query.isError) || (poolQueriesSettled && !poolStateReady));
  const isLoadingPoolInfo =
    isLoadingTickSpacing || (!isCreate && !!calculatedPoolPath && !hasPoolStateError && !poolStateReady);

  const segmentCurrentPrice = useMemo(() => {
    if (isCreate) return startPrice || 0;
    if (!poolStateReady) return 0;
    if (poolFromDb?.price == null) return 0;
    return poolFromDb.price || tickToPrice(poolFromDb.currentTick);
  }, [isCreate, startPrice, poolFromDb, poolStateReady]);

  const price = useMemo(() => {
    if (segmentCurrentPrice === 0) return 0;
    return isReverse ? 1 / segmentCurrentPrice : segmentCurrentPrice;
  }, [segmentCurrentPrice, isReverse]);

  const { liquiditySegments, isLoading: isLoadingLiquiditySegments } = usePoolLiquiditySegmentsByPath(
    calculatedPoolPath,
    {
      currentTick: poolFromDb?.currentTick,
      currentSqrtPriceX96: sqrtPriceX96 ?? undefined,
      currentPrice: segmentCurrentPrice,
      tokenA: orderedSegmentTokens?.[0],
      tokenB: orderedSegmentTokens?.[1],
      includeTokenAmounts: true,
      visibleTickRange: LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES[zoomLevel],
      binCount: LIQUIDITY_GRAPH_BIN_COUNT,
    },
    {
      enabled: !!calculatedPoolPath && !isCreate && poolStateReady,
      queryKey: [
        "useSelectPool/liquiditySegments",
        calculatedPoolPath,
        zoomLevel,
        isCreate,
        sqrtPriceX96?.toString(),
        segmentCurrentPrice,
      ],
    },
  );

  const liquidityOfTickPoints: [number, number][] = useMemo(() => {
    if (isCreate || !poolStateReady) return [];

    return liquiditySegments.map(segment => [tickToPrice(segment.minTick), Number(segment.graphHeightRatio)]);
  }, [isCreate, liquiditySegments, poolStateReady]);

  const poolPath = useMemo(() => {
    return latestPoolPath;
  }, [latestPoolPath]);

  const renderState = useCallback(
    (isIgnoreDefaultLoading = false) => {
      if (!tokenA || !tokenB || !feeTier) return "NONE";

      if (isCreate) {
        if (startPrice === null) {
          return "CREATE";
        }

        return "DONE";
      } else {
        if (hasPoolStateError) return "NONE";
        if (isLoadingPoolInfo || isLoadingLiquiditySegments || (isIgnoreDefaultLoading ? isLoading : null)) {
          return "LOADING";
        }
      }

      return "DONE";
    },
    [
      feeTier,
      isCreate,
      startPrice,
      tokenA,
      tokenB,
      isLoading,
      isLoadingPoolInfo,
      isLoadingLiquiditySegments,
      hasPoolStateError,
    ],
  );

  const minPrice = useMemo(() => {
    if (fullRange) {
      return swapFeeTierMaxPriceRangeMap?.minPrice;
    }
    return minPosition;
  }, [fullRange, minPosition, swapFeeTierMaxPriceRangeMap?.minPrice]);

  const maxPrice = useMemo(() => {
    if (fullRange) {
      return swapFeeTierMaxPriceRangeMap?.maxPrice;
    }
    return maxPosition;
  }, [fullRange, maxPosition, swapFeeTierMaxPriceRangeMap?.maxPrice]);

  const isOrderedPrice = useMemo(() => {
    if (isCreate) {
      return true;
    }

    if (!tokenA || !tokenB || !compareToken) {
      return true;
    }

    const checkedTokenAPath = checkGnotPath(tokenA.path);
    const checkedTokenBPath = checkGnotPath(tokenB.path);

    const isOrderedTokenPath = [checkedTokenAPath, checkedTokenBPath].sort(sortTokenPaths)[0] === checkedTokenAPath;

    const isOrderedCompareTokenPath = checkGnotPath(compareToken.path) === checkedTokenAPath;

    return isOrderedTokenPath === isOrderedCompareTokenPath;
  }, [isCreate, tokenA, tokenB, compareToken]);

  const orientedSqrtPriceX96 = useMemo(() => {
    if (isCreate) {
      if (startTick !== null) return tickToSqrtPriceX96(isReverse ? -startTick : startTick);
      return isValidCurrentPrice(price) ? tickToSqrtPriceX96(priceToTick(price)) : null;
    }
    if (!sqrtPriceX96) return null;
    return isOrderedPrice ? sqrtPriceX96 : invertSqrtPriceX96(sqrtPriceX96);
  }, [isCreate, startTick, isReverse, price, sqrtPriceX96, isOrderedPrice]);

  const depositAvailability = useMemo(() => {
    const comparisonSqrtPriceX96 = isCreate ? orientedSqrtPriceX96 : sqrtPriceX96;
    if (!comparisonSqrtPriceX96 || minPrice === null || maxPrice === null) return null;

    // Inverting a pool's Q96 price truncates at boundaries, so compare in canonical order.
    const reversed = !isCreate && !isOrderedPrice;
    const minTick = priceToTick(minPrice);
    const maxTick = priceToTick(maxPrice);
    if (!Number.isInteger(minTick) || !Number.isInteger(maxTick)) return null;
    const canonicalMinTick = reversed ? -maxTick : minTick;
    const canonicalMaxTick = reversed ? -minTick : maxTick;
    const base = comparisonSqrtPriceX96 < tickToSqrtPriceX96(canonicalMaxTick);
    const quote = comparisonSqrtPriceX96 > tickToSqrtPriceX96(canonicalMinTick);
    return reversed ? { base: quote, quote: base } : { base, quote };
  }, [isCreate, isOrderedPrice, orientedSqrtPriceX96, sqrtPriceX96, minPrice, maxPrice]);

  const depositRatio = useMemo(() => {
    if (!poolStateReady || !tokenA || !tokenB || minPrice === null || maxPrice === null || !compareToken) {
      return null;
    }

    const currentPrice = price;
    if (!isValidCurrentPrice(currentPrice)) {
      return null;
    }

    if (!depositAvailability) return null;
    if (!depositAvailability.base) return 0;
    if (!depositAvailability.quote) return 100;

    const currentMinPrice = fullRange ? swapFeeTierMaxPriceRangeMap.minPrice : minPrice;
    const currentMaxPrice = fullRange ? swapFeeTierMaxPriceRangeMap.maxPrice : maxPrice;

    const adjustAmountA = 1_000_000_000n;

    const currentSqrtPriceX96 = orientedSqrtPriceX96;
    if (!currentSqrtPriceX96) {
      return null;
    }

    const { amountA, amountB } = getDepositAmountsByAmountA(
      currentPrice,
      currentSqrtPriceX96,
      currentMinPrice,
      currentMaxPrice,
      adjustAmountA,
    );

    const compareIsTokenA = checkGnotPath(compareToken.path) === checkGnotPath(tokenA.path);
    const baseToken = compareIsTokenA ? tokenA : tokenB;
    const quoteToken = compareIsTokenA ? tokenB : tokenA;
    const baseAmount = BigNumber(makeDisplayTokenAmountString(baseToken, amountA) ?? "0");
    const quoteAmount = BigNumber(makeDisplayTokenAmountString(quoteToken, amountB) ?? "0");
    const sumOfAmounts = baseAmount.plus(quoteAmount);
    return sumOfAmounts.isZero() ? null : baseAmount.dividedBy(sumOfAmounts).multipliedBy(100).toNumber();
  }, [
    orientedSqrtPriceX96,
    depositAvailability,
    tokenA,
    tokenB,
    compareToken,
    minPrice,
    maxPrice,
    swapFeeTierMaxPriceRangeMap,
    isCreate,
    price,
    fullRange,
    poolStateReady,
  ]);

  const feeBoost = useMemo(() => {
    if (minPrice === null || maxPrice === null) {
      return null;
    }
    if (minPrice <= 0) {
      const minPriceLimit = swapFeeTierMaxPriceRangeMap.minPrice;
      return feeBoostRateByPrices(minPriceLimit, maxPrice);
    }
    return feeBoostRateByPrices(minPrice, maxPrice);
  }, [maxPrice, minPrice, swapFeeTierMaxPriceRangeMap]);

  const estimatedAPR = useMemo(() => {
    return calculateEstimatedAPR(poolFromDb?.feeApr, feeBoost);
  }, [feeBoost, poolFromDb?.feeApr]);

  function excuteInteraction(callback: () => void) {
    if (interactionType === "INTERACTION") {
      return;
    }
    setInteractionType("INTERACTION");
    new Promise(resolve => resolve(callback())).then(() => setInteractionType("FINISH"));
  }

  const changeMinPosition = useCallback(
    (num: number | null) => {
      if (num === null) {
        setMinPosition(null);
        return;
      }
      if (num <= swapFeeTierMaxPriceRangeMap.minPrice) {
        const { minPrice } = swapFeeTierMaxPriceRangeMap;
        setMinPosition(minPrice);
        return;
      }
      setMinPosition(num);
    },
    [swapFeeTierMaxPriceRangeMap],
  );

  const changeMaxPosition = useCallback(
    (num: number | null) => {
      if (num === null) {
        setMaxPosition(null);
        return;
      }
      if (num >= swapFeeTierMaxPriceRangeMap.maxPrice) {
        setMaxPosition(swapFeeTierMaxPriceRangeMap.maxPrice);
        return;
      }
      setMaxPosition(num);
    },
    [swapFeeTierMaxPriceRangeMap],
  );

  const increaseMinTick = useCallback(() => {
    excuteInteraction(() => {
      if (!tickSpacing || minPosition === null) {
        return;
      }
      const nearTick = priceToNearTick(minPosition, tickSpacing);
      if (nearTick < MAX_TICK - tickSpacing) {
        changeMinPosition(tickToPrice(nearTick + tickSpacing));
      }
    });
  }, [tickSpacing, minPosition, interactionType]);

  const decreaseMinTick = useCallback(() => {
    excuteInteraction(() => {
      if (!tickSpacing || minPosition === null) {
        return;
      }
      if (minPosition === 0) {
        return;
      }
      const nearTick = priceToNearTick(minPosition, tickSpacing);
      if (nearTick > MIN_TICK + tickSpacing) {
        changeMinPosition(tickToPrice(nearTick - tickSpacing));
      }
    });
  }, [minPosition, tickSpacing, interactionType]);

  const increaseMaxTick = useCallback(() => {
    excuteInteraction(() => {
      if (!tickSpacing || maxPosition === null) {
        return;
      }
      const nearTick = priceToNearTick(maxPosition, tickSpacing);
      if (nearTick < MAX_TICK - tickSpacing) {
        changeMaxPosition(tickToPrice(nearTick + tickSpacing));
      }
    });
  }, [interactionType, tickSpacing, maxPosition]);

  const decreaseMaxTick = useCallback(() => {
    excuteInteraction(() => {
      if (!tickSpacing || maxPosition === null) {
        return;
      }
      const nearTick = priceToNearTick(maxPosition, tickSpacing);
      if (nearTick > MIN_TICK + tickSpacing) {
        changeMaxPosition(tickToPrice(nearTick - tickSpacing));
      }
    });
  }, [maxPosition, tickSpacing, interactionType]);

  const resetRange = useCallback(() => {
    const [defaultMinPosition, defaultMaxPosition] = priceRangeRef.current;

    excuteInteraction(() => {
      setZoomLevel(LIQUIDITY_GRAPH_INITIAL_ZOOM_LEVEL);
      setFullRange(false);
      changeMinPosition(defaultMinPosition);
      changeMaxPosition(defaultMaxPosition);
    });
  }, [interactionType]);

  const zoomIn = useCallback(() => {
    if (zoomLevel + 1 < LIQUIDITY_GRAPH_VISIBLE_TICK_RANGES.length) {
      setZoomLevel(zoomLevel + 1);
    }
  }, [zoomLevel]);

  const zoomOut = useCallback(() => {
    if (zoomLevel > 0) {
      setZoomLevel(zoomLevel - 1);
    }
  }, [zoomLevel]);

  const selectFullRange = useCallback(() => {
    const maxPriceRange = swapFeeTierMaxPriceRangeMap;
    setZoomLevel(0);
    setMinPosition(maxPriceRange.minPrice);
    setMaxPosition(maxPriceRange.maxPrice);
    setFullRange(true);
  }, [swapFeeTierMaxPriceRangeMap]);

  useEffect(() => {
    setPoolInfoQuery({
      isLoading: isLoadingPoolInfo,
    });
  }, [isLoadingPoolInfo, setPoolInfoQuery]);

  useEffect(() => {
    priceRangeRef.current = [...defaultPriceRange];
  }, [defaultPriceRange]);

  useEffect(() => {
    if (interactionType === "TICK_UPDATE") {
      if (minPosition === null || maxPosition === null || !tickSpacing) {
        return;
      }
      const minNearTick = priceToNearTick(minPosition, tickSpacing);
      const maxNearTick = priceToNearTick(maxPosition, tickSpacing);
      if (!Number.isInteger(minNearTick) || !Number.isInteger(maxNearTick)) {
        setInteractionType("FINISH");
        return;
      }
      setMinPosition(tickToPrice(minNearTick));
      setMaxPosition(tickToPrice(maxNearTick));
      setInteractionType("FINISH");
    }
  }, [interactionType, minPosition, maxPosition, tickSpacing]);

  useEffect(() => {
    if (calculatedPoolPath) {
      setLatestPoolPath(calculatedPoolPath);
    } else {
      setLatestPoolPath(null);
    }
  }, [calculatedPoolPath]);

  useEffect(() => {
    if (!options || !feeTier) {
      return;
    }
    const feeStr = `${SwapFeeTierInfoMap[feeTier].fee}`;
    const isEndMinTick = isEndTickBy(options.tickLower, feeStr);
    const isEndMaxTick = isEndTickBy(options.tickUpper, feeStr);
    setMinPosition(isEndMinTick ? swapFeeTierMaxPriceRangeMap.minPrice : tickToPrice(options.tickLower));
    setMaxPosition(isEndMaxTick ? swapFeeTierMaxPriceRangeMap.maxPrice : tickToPrice(options.tickUpper));

    setFullRange(isEndMinTick && isEndMaxTick);
  }, [options, feeTier, swapFeeTierMaxPriceRangeMap]);

  useEffect(() => {
    setCurrentPoolPath(latestPoolPath);
  }, [latestPoolPath, setCurrentPoolPath]);

  return {
    startPrice,
    startTick,
    orientedSqrtPriceX96,
    liquiditySegments: isCreate || !poolStateReady ? [] : liquiditySegments,
    poolPath,
    renderState,
    feeTier,
    tickSpacing: tickSpacing ?? 1,
    minPosition,
    setMinPosition: changeMinPosition,
    maxPosition,
    setMaxPosition: changeMaxPosition,
    compareToken,
    setCompareToken: (token: TokenModel | null) => {
      setCompareToken(token);
      setGlobalCompareToken(token);
    },
    currentPrice: poolStateReady ? price : null,
    minPrice,
    maxPrice,
    depositRatio,
    depositAvailability,
    feeBoost,
    feeApr: poolStateReady ? poolFromDb?.feeApr || null : null,
    estimatedAPR: poolStateReady ? estimatedAPR : null,
    increaseMinTick,
    decreaseMinTick,
    increaseMaxTick,
    decreaseMaxTick,
    selectedFullRange: fullRange,
    setFullRange,
    selectFullRange,
    resetRange,
    focusPosition,
    setFocusPosition,
    zoomLevel,
    zoomIn,
    zoomOut,
    liquidityOfTickPoints,
    isCreate,
    setInteractionType,
    isChangeMinMax,
    setIsChangeMinMax,
    isOrderedPrice,
    isLoading: isLoading || isLoadingPoolInfo || isLoadingLiquiditySegments,
    currentPoolPath,
    poolFromDb,
    liquidity,
    sqrtPriceX96,
  };
};
