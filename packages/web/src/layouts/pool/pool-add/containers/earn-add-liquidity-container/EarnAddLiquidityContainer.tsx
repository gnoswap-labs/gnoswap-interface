import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AddLiquiditySubmitType, PriceRangeMeta, PriceRangeType, SwapFeeTierType } from "@constants/option.constant";
import { PAGE_PATH } from "@constants/page.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useLoading } from "@hooks/common/use-loading";
import { useRouterBack } from "@hooks/common/use-router-back";
import { useSlippage } from "@hooks/common/use-slippage";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { useTokenAmountInput } from "@hooks/token/data/use-token-amount-input";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useConnectWalletModal } from "@hooks/wallet/ui/use-connect-wallet-modal";
import { isNativeToken, isTokenTradable, TokenModel } from "@models/token/token-model";
import { SwapState } from "@states/index";
import { formatRate } from "@utils/new-number-utils";
import { makeRouteUrl, replaceRouteUrlWithoutNavigation } from "@utils/page.utils";
import { makeDisplayPrice } from "@utils/pool-utils";
import { sortTokenPaths } from "@utils/sort-utils";
import {
  getDepositAmountsByAmountA,
  getDepositAmountsByAmountB,
  makeSwapFeeTier,
  priceToBoundedTick,
  tickToPrice,
} from "@utils/swap-utils";
import { makeDisplayTokenAmountString, makeRawTokenAmount } from "@utils/token-utils";

import { useReferral } from "@hooks/common/use-referral";
import { usePool } from "@hooks/pool/data/use-pool";
import { usePoolAddLiquidityConfirmModal } from "@hooks/pool/ui/use-pool-add-liquidity-confirm-modal";
import { checkGnotPath, isSameToken } from "@utils/common";
import PoolAddLiquidity, { PriceRangeSummary } from "../../components/pool-add-liquidity/PoolAddLiquidity";
import { makePriceRangesWithApr } from "../../../common/components/select-price-range/select-price-range.utils";
import { resolvePoolAddStartingTick, snapPoolAddStartingTick } from "./EarnAddLiquidityContainer.utils";

export const SWAP_FEE_TIERS: SwapFeeTierType[] = ["FEE_100", "FEE_500", "FEE_3000", "FEE_10000"];

const PRICE_RANGES: PriceRangeMeta[] = [
  { type: "Active", text: "[-10% / +10%]" },
  { type: "Passive", text: "[-50% / +100%]" },
  { type: "Custom" },
];

const EarnAddLiquidityContainer: React.FC = () => {
  const { i18n } = useTranslation();
  const router = useCustomRouter();
  useRouterBack();

  const { getCurrentReferralAddress } = useReferral();
  const referralFromUrl = router.getReferrerParameter();
  const hasUrlReferralParameter = useMemo(() => referralFromUrl != null, [referralFromUrl]);

  const [swapValue, setSwapValue] = useAtom(SwapState.swap);
  const {
    tokenA: selectedTokenA = null,
    tokenB: selectedTokenB = null,
    type = "EXACT_IN",
    isReverted,
    isKeepToken = false,
  } = swapValue;
  const tokenA = selectedTokenA && isTokenTradable(selectedTokenA) ? selectedTokenA : null;
  const tokenB = selectedTokenB && isTokenTradable(selectedTokenB) ? selectedTokenB : null;
  const hasRejectedToken = (!!selectedTokenA && !tokenA) || (!!selectedTokenB && !tokenB);

  const tokenAAmountInput = useTokenAmountInput(tokenA);
  const tokenBAmountInput = useTokenAmountInput(tokenB);
  const [exactType, setExactType] = useState<"EXACT_IN" | "EXACT_OUT">("EXACT_IN");
  const [swapFeeTier, setSwapFeeTier] = useState<SwapFeeTierType | null>(null);
  const [priceRanges] = useState<PriceRangeMeta[]>(PRICE_RANGES);
  const [priceRange, setPriceRange] = useState<PriceRangeMeta | null>(null);
  const [priceRangeTypeFromUrl, setPriceRangeTypeFromUrl] = useState<PriceRangeType | null>();
  const [initialized, setInitialized] = useState(false);
  const [defaultPrice, setDefaultPrice] = useState<number | null>(null);
  const initializedFeeTier = useRef<string>();
  const selectedFeeTierPair = useRef<string>();
  const lastPoolPathRef = useRef<string>();
  const initializedPriceRangeKey = useRef<string>();

  const { openModal: openConnectWalletModal } = useConnectWalletModal();

  const { connected: connectedWallet, account, switchNetwork, isSwitchNetwork } = useWallet();
  const { slippage, changeSlippage } = useSlippage();
  const {
    updateBalances,
    updateTokenPrices,
    tokens,
    loading: isLoadingTokens,
  } = useTokenData(true);
  const [createOption, setCreateOption] = useState<{
    startTick: number | null;
    isCreate: boolean;
  }>({ isCreate: false, startTick: null });
  const startPrice = createOption.startTick === null ? null : tickToPrice(createOption.startTick);
  const selectPool = useSelectPool({
    tokenA,
    tokenB,
    feeTier: swapFeeTier,
    isCreate: createOption.isCreate,
    startPrice,
    startTick: createOption.startTick,
  });

  const priceRangesWithApr = useMemo(
    () =>
      makePriceRangesWithApr(PRICE_RANGES, {
        currentPrice: selectPool.currentPrice,
        feeTier: swapFeeTier,
        tickSpacing: selectPool.tickSpacing,
        feeApr: selectPool.feeApr,
        isCustomSelected: priceRange?.type === "Custom",
        customMinPrice: selectPool.minPrice,
        customMaxPrice: selectPool.maxPrice,
      }),
    [
      selectPool.currentPrice,
      selectPool.feeApr,
      selectPool.maxPrice,
      selectPool.minPrice,
      selectPool.tickSpacing,
      priceRange?.type,
      swapFeeTier,
    ],
  );
  const {
    fetching: isFetchingFeetierOfLiquidityMap,
    pools,
    feetierOfLiquidityMap,
    createPool,
    addLiquidity,
    isFetchedPools,
    isFetchingPools,
  } = usePool({
    tokenA,
    tokenB,
    compareToken: selectPool.compareToken,
    isReverted,
  });

  const { openAddPositionModal } = usePoolAddLiquidityConfirmModal({
    tokenA,
    tokenB,
    tokenAAmountInput,
    tokenBAmountInput,
    selectPool,
    slippage,
    swapFeeTier,
    createPool,
    addLiquidity,
  });

  const { isLoading: isLoadingCommon } = useLoading();

  const sqrtPriceX96 = selectPool.orientedSqrtPriceX96;

  const priceRangeSummary: PriceRangeSummary = useMemo(() => {
    let depositRatio = "-";
    let feeBoost: string = "-";
    let estimatedApr: string = formatRate(selectPool.estimatedAPR) ?? "-";

    if (selectPool.selectedFullRange) {
      const tokenASymbol =
        tokenA?.symbol === selectPool.compareToken?.symbol ? tokenA?.displaySymbol : tokenB?.displaySymbol;
      const tokenBSymbol =
        tokenA?.symbol === selectPool.compareToken?.symbol ? tokenB?.displaySymbol : tokenA?.displaySymbol;
      depositRatio = `50.0% ${tokenASymbol} / 50.0% ${tokenBSymbol}`;
      return {
        depositRatio,
        feeBoost: "x1",
        estimatedApr,
      };
    }

    const tokenAdepositRatio = selectPool.depositRatio;
    if (tokenAdepositRatio !== null) {
      const tokenARatioStr = BigNumber(tokenAdepositRatio).toFixed(1);
      const tokenBRatioStr = BigNumber(100 - tokenAdepositRatio).toFixed(1);
      const tokenASymbol =
        tokenA?.symbol === selectPool.compareToken?.symbol ? tokenA?.displaySymbol : tokenB?.displaySymbol;
      const tokenBSymbol =
        tokenA?.symbol === selectPool.compareToken?.symbol ? tokenB?.displaySymbol : tokenA?.displaySymbol;
      depositRatio = `${tokenARatioStr}% ${tokenASymbol} / ${tokenBRatioStr}% ${tokenBSymbol}`;
    }
    if (tokenAdepositRatio === 0 || tokenAdepositRatio === 100) {
      estimatedApr = "-";
    } else {
      feeBoost = selectPool.feeBoost === null ? "-" : `x${selectPool.feeBoost}`;
    }

    return {
      depositRatio,
      feeBoost,
      estimatedApr,
    };
  }, [
    selectPool.compareToken?.symbol,
    selectPool.depositRatio,
    selectPool.feeBoost,
    selectPool.selectedFullRange,
    tokenA?.symbol,
    tokenA?.displaySymbol,
    tokenB?.displaySymbol,
    selectPool.estimatedAPR,
  ]);

  const submitType: AddLiquiditySubmitType = useMemo(() => {
    if (!connectedWallet) {
      return "CONNECT_WALLET";
    }
    if (isSwitchNetwork) {
      return "SWITCH_NETWORK";
    }
    if (!tokenA || !tokenB) {
      return "INVALID_PAIR";
    }
    if (selectPool.minPrice !== null && selectPool.maxPrice !== null && selectPool.minPrice >= selectPool.maxPrice) {
      return "INVALID_RANGE";
    }
    if (!BigNumber(tokenAAmountInput.amount || "0").isGreaterThan(0) && !BigNumber(tokenBAmountInput.amount || "0").isGreaterThan(0)) {
      return "ENTER_AMOUNT";
    }
    if (BigNumber(tokenAAmountInput.amount || "0").isLessThan("0.000001") && BigNumber(tokenBAmountInput.amount || "0").isLessThan("0.000001")) {
      return "AMOUNT_TOO_LOW";
    }
    if (BigNumber(tokenAAmountInput.amount).isGreaterThan(tokenAAmountInput.balance.replace(/,/g, ""))) {
      return "INSUFFICIENT_BALANCE";
    }
    if (BigNumber(tokenBAmountInput.amount).isGreaterThan(tokenBAmountInput.balance.replace(/,/g, ""))) {
      return "INSUFFICIENT_BALANCE";
    }
    const ordered = checkGnotPath(selectPool.compareToken?.path ?? "") === checkGnotPath(tokenA.path);
    const checkTokenA = ordered ? selectPool.depositAvailability?.base : selectPool.depositAvailability?.quote;
    const checkTokenB = ordered ? selectPool.depositAvailability?.quote : selectPool.depositAvailability?.base;
    if (checkTokenA && !BigNumber(tokenAAmountInput.amount).isGreaterThan(0)) {
      return "ENTER_AMOUNT";
    }
    if (checkTokenB && !BigNumber(tokenBAmountInput.amount).isGreaterThan(0)) {
      return "ENTER_AMOUNT";
    }
    return "CREATE_POOL";
  }, [
    connectedWallet,
    isSwitchNetwork,
    tokenA,
    tokenB,
    tokenAAmountInput.amount,
    tokenAAmountInput.balance,
    tokenBAmountInput.amount,
    tokenBAmountInput.balance,
    selectPool.minPrice,
    selectPool.maxPrice,
    selectPool.compareToken?.path,
    selectPool.depositAvailability,
  ]);

  const selectSwapFeeTier = useCallback(
    (feeTier: SwapFeeTierType, options: { resetStartPrice?: boolean } = {}) => {
      selectedFeeTierPair.current = [tokenA?.path, tokenB?.path]
        .filter(item => item !== undefined)
        .sort(sortTokenPaths)
        .join(":");
      setSwapFeeTier(feeTier);
      const poolFeeTier = pools.map(pool => makeSwapFeeTier(pool.fee));
      const existPool = poolFeeTier.includes(feeTier);

      setCreateOption(prev => ({
        isCreate: !existPool,
        startTick: existPool || options.resetStartPrice ? null : prev.startTick,
      }));
    },
    [pools, tokenA?.path, tokenB?.path],
  );

  const changePriceRange = useCallback(
    (priceRange: PriceRangeMeta) => {
      setPriceRange(priceRange);

      if (priceRange.type !== "Custom") {
        selectPool.setIsChangeMinMax(false);
        selectPool.setFullRange(false);
      }

      // If you've already set a starting price, update it to apply tick spacing.
      if (createOption.isCreate && createOption.startTick !== null) {
        setCreateOption(prev => ({
          ...prev,
          startTick:
            prev.startTick === null ? null : snapPoolAddStartingTick(prev.startTick, selectPool.tickSpacing),
        }));
      }
    },
    [createOption, selectPool],
  );

  useEffect(() => {
    if (selectPool.isChangeMinMax) {
      setPriceRange({ type: "Custom" });
    }
  }, [selectPool.isChangeMinMax]);

  useEffect(() => {
    if (priceRange?.type !== "Custom") {
      selectPool.setIsChangeMinMax(false);
    } else {
      selectPool.setIsChangeMinMax(true);
    }
  }, [priceRange?.type]);

  const resetPoolAddForm = useCallback(() => {
    tokenAAmountInput.changeAmount("");
    tokenBAmountInput.changeAmount("");
    setExactType("EXACT_IN");
    setSwapFeeTier(null);
    setPriceRange(null);
    selectedFeeTierPair.current = undefined;
    lastPoolPathRef.current = undefined;
    setPriceRangeTypeFromUrl(null);
    initializedPriceRangeKey.current = undefined;
    setDefaultPrice(null);
    setCreateOption({ isCreate: false, startTick: null });
    selectPool.resetRange();
    selectPool.setIsChangeMinMax(false);
  }, [selectPool, tokenAAmountInput, tokenBAmountInput]);

  useEffect(() => {
    if (!hasRejectedToken) {
      return;
    }
    setSwapValue(prev => ({
      ...prev,
      tokenA: prev.tokenA && isTokenTradable(prev.tokenA) ? prev.tokenA : null,
      tokenB: prev.tokenB && isTokenTradable(prev.tokenB) ? prev.tokenB : null,
    }));
  }, [hasRejectedToken, setSwapValue]);

  const changeTokenA = useCallback(
    (token: TokenModel) => {
      if (!isTokenTradable(token)) {
        return;
      }
      if (!isSameToken(token.path, tokenA?.path || "")) {
        resetPoolAddForm();
      }

      setSwapValue(prev => {
        if (isSameToken(token.path, prev.tokenB?.path || "")) {
          return {
            tokenA: token,
            tokenB: null,
            type: type,
          };
        }
        const nextTokenA = prev.tokenB?.path === token.path ? prev.tokenB : token;
        const nextTokenB = prev.tokenB?.path === token.path ? prev.tokenA : prev.tokenB;
        selectPool.setCompareToken(token);
        if (!nextTokenA || !nextTokenB) {
          selectSwapFeeTier("NONE");
        }
        return {
          tokenA: nextTokenA,
          tokenB: nextTokenB,
          type: type,
          isReverted: false,
          isKeepToken: !isKeepToken,
        };
      });
    },
    [isKeepToken, resetPoolAddForm, selectPool, selectSwapFeeTier, setSwapValue, tokenA?.path, type],
  );

  const changeTokenB = useCallback(
    (token: TokenModel) => {
      if (!isTokenTradable(token)) {
        return;
      }
      if (!isSameToken(token.path, tokenB?.path || "")) {
        resetPoolAddForm();
      }

      setSwapValue(prev => {
        if (isSameToken(token.path, prev.tokenA?.path || "")) {
          return {
            tokenA: null,
            tokenB: token,
            type: type,
          };
        }
        const nextTokenA = prev.tokenA?.path === token.path ? prev.tokenB : prev.tokenA;
        const nextTokenB = prev.tokenA?.path === token.path ? prev.tokenA : token;
        if (!nextTokenA || !nextTokenB) {
          selectSwapFeeTier("NONE");
        }
        return {
          tokenB: nextTokenB,
          tokenA: nextTokenA,
          type: type,
          isReverted: false,
        };
      });
    },
    [resetPoolAddForm, selectSwapFeeTier, setSwapValue, tokenB?.path, type],
  );

  const changeStartingPrice = useCallback(
    (price: string) => {
      if (price === "" || !swapFeeTier || !tokenA || !tokenB) {
        setCreateOption(prev => ({
          ...prev,
          startTick: null,
        }));
        return;
      }
      const startTick = resolvePoolAddStartingTick(price, tokenA, tokenB, selectPool.tickSpacing);
      if (startTick === null) {
        setCreateOption(prev => ({
          ...prev,
          startTick: null,
        }));
        return;
      }

      setCreateOption(prev => ({
        ...prev,
        startTick,
      }));
    },
    [selectPool.tickSpacing, swapFeeTier, tokenA, tokenB],
  );

  const updateTokenBAmountByTokenA = useCallback(
    (amount: string) => {
      if (!selectPool.currentPrice || (!selectPool.isCreate && !sqrtPriceX96)) {
        tokenBAmountInput.changeAmount("0");
        return;
      }

      if (BigNumber(amount).isNaN() || !BigNumber(amount).isFinite()) {
        return;
      }

      if (!amount || !tokenA || !tokenB) {
        return;
      }

      if (selectPool.minPrice === null || selectPool.maxPrice === null) {
        return;
      }

      const currentSqrtPriceX96 = sqrtPriceX96;
      if (!currentSqrtPriceX96) {
        return null;
      }

      const amountRaw = makeRawTokenAmount(tokenA, amount) || 0;
      const compareIsTokenA = checkGnotPath(selectPool.compareToken?.path ?? tokenA.path) === checkGnotPath(tokenA.path);
      const amounts = (compareIsTokenA ? getDepositAmountsByAmountA : getDepositAmountsByAmountB)(
        selectPool.currentPrice, currentSqrtPriceX96, selectPool.minPrice, selectPool.maxPrice, BigInt(amountRaw),
      );
      const pairedAmount = compareIsTokenA ? amounts.amountB : amounts.amountA;
      tokenBAmountInput.changeAmount(makeDisplayTokenAmountString(tokenB, pairedAmount) ?? "0");
    },
    [
      selectPool.isCreate,
      selectPool.currentPrice,
      sqrtPriceX96,
      selectPool.compareToken?.path,
      selectPool.minPrice,
      selectPool.maxPrice,
      tokenA,
      tokenB,
      tokenBAmountInput.changeAmount,
    ],
  );

  const updateTokenAAmountByTokenB = useCallback(
    (amount: string) => {
      if (!selectPool.currentPrice || (!selectPool.isCreate && !sqrtPriceX96)) {
        tokenAAmountInput.changeAmount("0");
        return;
      }

      if (BigNumber(amount).isNaN() || !BigNumber(amount).isFinite()) {
        return;
      }

      if (!amount || !tokenA || !tokenB) {
        return;
      }

      if (selectPool.minPrice === null || selectPool.maxPrice === null) {
        return;
      }

      const currentSqrtPriceX96 = sqrtPriceX96;
      if (!currentSqrtPriceX96) {
        return null;
      }

      const amountRaw = makeRawTokenAmount(tokenB, amount) || 0;
      const compareIsTokenA = checkGnotPath(selectPool.compareToken?.path ?? tokenA.path) === checkGnotPath(tokenA.path);
      const amounts = (compareIsTokenA ? getDepositAmountsByAmountB : getDepositAmountsByAmountA)(
        selectPool.currentPrice, currentSqrtPriceX96, selectPool.minPrice, selectPool.maxPrice, BigInt(amountRaw),
      );
      const pairedAmount = compareIsTokenA ? amounts.amountA : amounts.amountB;
      tokenAAmountInput.changeAmount(makeDisplayTokenAmountString(tokenA, pairedAmount) ?? "0");
    },
    [
      selectPool.isCreate,
      selectPool.currentPrice,
      sqrtPriceX96,
      selectPool.compareToken?.path,
      selectPool.minPrice,
      selectPool.maxPrice,
      tokenA,
      tokenB,
      tokenAAmountInput.changeAmount,
    ],
  );

  const changeTokenAAmount = useCallback(
    (amount: string) => {
      tokenAAmountInput.changeAmount(amount);
      setExactType("EXACT_IN");
      updateTokenBAmountByTokenA(amount);
    },
    [tokenAAmountInput.changeAmount, updateTokenBAmountByTokenA],
  );

  const changeTokenBAmount = useCallback(
    (amount: string) => {
      tokenBAmountInput.changeAmount(amount);
      setExactType("EXACT_OUT");
      updateTokenAAmountByTokenB(amount);
    },
    [tokenBAmountInput.changeAmount, updateTokenAAmountByTokenB],
  );

  const submit = useCallback(() => {
    if (submitType === "CONNECT_WALLET") {
      openConnectWalletModal();
      return;
    }
    if (submitType === "SWITCH_NETWORK") {
      switchNetwork();
      return;
    }
    if (submitType !== "CREATE_POOL") {
      return;
    }
    if (!tokenA || !tokenB || !priceRange || !swapFeeTier) {
      return;
    }
    openAddPositionModal();
  }, [
    submitType,
    tokenA,
    tokenB,
    priceRange,
    swapFeeTier,
    openAddPositionModal,
    openConnectWalletModal,
    switchNetwork,
  ]);

  useEffect(() => {
    if (exactType === "EXACT_IN") {
      updateTokenBAmountByTokenA(tokenAAmountInput.amount);
    } else {
      updateTokenAAmountByTokenB(tokenBAmountInput.amount);
    }
  }, [
    exactType,
    tokenAAmountInput.amount,
    tokenBAmountInput.amount,
    updateTokenBAmountByTokenA,
    updateTokenAAmountByTokenB,
  ]);

  useEffect(() => {
    updateTokenPrices();

    setSwapValue({
      tokenA: null,
      tokenB: null,
      type: "EXACT_IN",
    });

    return () => {
      setSwapValue({
        tokenA: null,
        tokenB: null,
        type: "EXACT_IN",
      });
    };
  }, []);

  useEffect(() => {
    if (account?.address) {
      updateBalances();
    }
  }, [account?.address]);

  useEffect(() => {
    if (tokens.length === 0 || Object.keys(router.query).length === 0) {
      return;
    }
    if (!initialized) {
      setInitialized(true);
      const query = router.query;
      const { price_range_type } = query;
      const currentTokenA =
        tokens.find((token: TokenModel) => token.path === query.tokenA && isTokenTradable(token)) || null;
      const currentTokenB =
        tokens.find((token: TokenModel) => token.path === query.tokenB && isTokenTradable(token)) || null;

      if (typeof price_range_type === "string") {
        setPriceRangeTypeFromUrl(price_range_type as PriceRangeType);
      }

      setSwapValue({
        tokenA: currentTokenA,
        tokenB: currentTokenB,
        type: "EXACT_IN",
      });
      return;
    }
  }, [initialized, router, tokens]);

  // Set price range at initialization
  useEffect(() => {
    if (!isFetchedPools || !swapFeeTier || !tokenA || !tokenB || swapFeeTier === "NONE") {
      return;
    }

    const poolFeeTier = pools.map(pool => makeSwapFeeTier(pool.fee));
    const existPool = poolFeeTier.includes(swapFeeTier);

    const priceRangeKey = [tokenA.path, tokenB.path, swapFeeTier, existPool ? "exists" : "create"].join(":");
    if (initializedPriceRangeKey.current === priceRangeKey) {
      return;
    }
    initializedPriceRangeKey.current = priceRangeKey;

    if (existPool) {
      const defaultPriceRangeType = priceRangeTypeFromUrl ?? "Passive";
      setPriceRange(priceRanges.find(range => range.type === defaultPriceRangeType) || null);
    } else {
      setPriceRange(priceRanges.find(range => range.type === "Custom") || null);
    }
  }, [swapFeeTier, pools, isFetchedPools, priceRanges, tokenA, tokenB, priceRangeTypeFromUrl]);

  useEffect(() => {
    if (pools.length > 0 && tokenA && tokenB && selectPool.compareToken) {
      const tokenPair = [tokenA.wrappedPath || tokenA.path, tokenB.wrappedPath || tokenB.path].sort(sortTokenPaths);
      const compareToken = selectPool.compareToken;
      const reverse =
        tokenPair.findIndex(path => {
          if (compareToken) {
            return isNativeToken(compareToken) ? compareToken.wrappedPath === path : compareToken.path === path;
          }
          return false;
        }) === 1;
      const mostLiquidPool = pools.reduce((largest, pool) =>
        Number(pool.liquidity) > Number(largest.liquidity) ? pool : largest,
      );
      const priceOfMaxLiquidity = mostLiquidPool.price || null;
      if (priceOfMaxLiquidity) {
        const maxPrice = reverse ? 1 / priceOfMaxLiquidity : priceOfMaxLiquidity;
        setDefaultPrice(makeDisplayPrice(maxPrice, tokenA, tokenB));
      } else {
        setDefaultPrice(null);
      }
    } else {
      setDefaultPrice(null);
    }
  }, [pools, selectPool.compareToken, tokenA, tokenB]);


  useEffect(() => {
    const pair = [tokenA?.path, tokenB?.path]
      .filter(item => item !== undefined)
      .sort(sortTokenPaths)
      .join(":");

    const isDifferentPair = pair !== lastPoolPathRef.current;

    if (!!tokenA && !!tokenB && isFetchedPools) {
      if (isDifferentPair && selectedFeeTierPair.current !== pair) {
        const initialTier = router.query?.fee_tier
          ? (`FEE_${router.query.fee_tier}` as SwapFeeTierType)
          : "FEE_3000";
        selectSwapFeeTier(initialTier, { resetStartPrice: true });
      } else if (swapFeeTier && swapFeeTier !== "NONE") {
        const existPool = pools.some(pool => makeSwapFeeTier(pool.fee) === swapFeeTier);
        setCreateOption(prev => (prev.isCreate === !existPool ? prev : { ...prev, isCreate: !existPool }));
      }
      lastPoolPathRef.current = pair;
      setSwapValue(prev => ({
        ...prev,
        tokenA,
        tokenB,
        type: "EXACT_IN",
      }));
    }
  }, [tokenA, tokenB, isFetchedPools, pools, swapFeeTier, router.query?.fee_tier, setSwapValue, selectSwapFeeTier]);

  useEffect(() => {
    if (!initializedFeeTier.current) {
      initializedFeeTier.current = swapFeeTier as string;
    }
  }, [swapFeeTier]);

  const handleSwapValue = useCallback(() => {
    setSwapValue(prev => {
      return {
        ...prev,
        tokenA: prev.tokenB,
        tokenB: prev.tokenA,
        isEarnChanged: true,
        isReverted: true,
        isKeepToken: !prev.isKeepToken,
      };
    });
  }, [setSwapValue]);

  const nextTickLower = useMemo(() => {
    if (selectPool.minPosition !== null && swapFeeTier) {
      return priceToBoundedTick(selectPool.minPosition, swapFeeTier);
    }
    return null;
  }, [selectPool.minPosition, swapFeeTier]);

  const nextTickUpper = useMemo(() => {
    if (selectPool.maxPosition !== null && swapFeeTier) {
      return priceToBoundedTick(selectPool.maxPosition, swapFeeTier);
    }
    return null;
  }, [selectPool.maxPosition, swapFeeTier]);

  const computedFeeTier = useMemo(() => {
    if (!initializedFeeTier.current) {
      return router.query.fee_tier;
    }

    return swapFeeTier === "NONE" ? "" : (swapFeeTier || "").slice(4).toString();
  }, [initializedFeeTier.current, router.query.fee_tier, swapFeeTier]);

  const computedPriceRange = useMemo(() => {
    return priceRange?.type.toString();
  }, [priceRange]);

  const currentReferralAddress = getCurrentReferralAddress();

  useEffect(() => {
    if (swapFeeTier && router.isReady) {
      const query = {
        tokenA: tokenA?.path,
        tokenB: tokenB?.path,
        fee_tier: typeof computedFeeTier === "string" ? computedFeeTier : undefined,
        price_range_type: typeof computedPriceRange === "string" ? computedPriceRange : undefined,
        tickLower: nextTickLower,
        tickUpper: nextTickUpper,
        ...(hasUrlReferralParameter ? { referrer: currentReferralAddress } : {}),
      };
      replaceRouteUrlWithoutNavigation(PAGE_PATH.EARN_ADD, makeRouteUrl(PAGE_PATH.EARN_ADD, query));
    }
  }, [
    swapFeeTier,
    tokenA?.path,
    tokenB?.path,
    nextTickLower,
    nextTickUpper,
    computedFeeTier,
    computedPriceRange,
    currentReferralAddress,
    i18n.language,
    hasUrlReferralParameter,
  ]);

  const showDim = useMemo(() => {
    return isFetchedPools && !!(tokenA && tokenB && selectPool.isCreate && createOption.startTick === null);
  }, [isFetchedPools, tokenA, tokenB, selectPool.isCreate, createOption.startTick]);

  const isLoadingSelectFeeTier = useMemo(() => {
    return isFetchingFeetierOfLiquidityMap || isFetchingPools || isLoadingCommon;
  }, [isFetchingFeetierOfLiquidityMap, isFetchingPools, isLoadingCommon]);

  const isLoadingSelectPriceRange = useMemo(() => {
    return isFetchingPools || isLoadingCommon;
  }, [isFetchingPools, isLoadingCommon]);

  return (
    <PoolAddLiquidity
      isLoadingTokens={isLoadingTokens}
      defaultPrice={defaultPrice}
      tokenA={tokenA}
      tokenB={tokenB}
      tokenAInput={tokenAAmountInput}
      tokenBInput={tokenBAmountInput}
      changeTokenA={changeTokenA}
      changeTokenB={changeTokenB}
      changeTokenAAmount={changeTokenAAmount}
      changeTokenBAmount={changeTokenBAmount}
      feeTiers={SWAP_FEE_TIERS}
      feetierOfLiquidityMap={feetierOfLiquidityMap}
      feeTier={swapFeeTier}
      selectFeeTier={selectSwapFeeTier}
      priceRanges={priceRangesWithApr}
      priceRange={priceRange}
      priceRangeSummary={priceRangeSummary}
      changePriceRange={changePriceRange}
      pools={pools}
      currentTick={null}
      submitType={submitType}
      submit={submit}
      isEarnAdd={true}
      connected={connectedWallet}
      slippage={slippage}
      changeSlippage={changeSlippage}
      selectPool={selectPool}
      changeStartingPrice={changeStartingPrice}
      createOption={{ isCreate: createOption.isCreate, startPrice }}
      handleSwapValue={handleSwapValue}
      isKeepToken={isKeepToken}
      /// Update with provided price range, if receive undefine set to default price range
      setPriceRange={type => {
        setPriceRange(PRICE_RANGES.find(item => item.type === (type || "Passive")) ?? null);
      }}
      resetPriceRangeTypeTarget={"Passive"}
      showDim={showDim}
      isLoadingSelectFeeTier={isLoadingSelectFeeTier}
      isLoadingSelectPriceRange={isLoadingSelectPriceRange}
    />
  );
};

export default EarnAddLiquidityContainer;
