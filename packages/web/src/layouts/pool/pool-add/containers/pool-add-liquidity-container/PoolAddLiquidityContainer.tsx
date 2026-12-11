import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AddLiquiditySubmitType,
  DefaultTick,
  PriceRangeMeta,
  PriceRangeType,
  SwapFeeTierType,
} from "@constants/option.constant";
import { PAGE_PATH, QUERY_PARAMETER } from "@constants/page.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useLoading } from "@hooks/common/use-loading";
import { useRouterBack } from "@hooks/common/use-router-back";
import { useSlippage } from "@hooks/common/use-slippage";
import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useTokenAmountInput } from "@hooks/token/data/use-token-amount-input";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useConnectWalletModal } from "@hooks/wallet/ui/use-connect-wallet-modal";
import { isNativeToken, isTokenTradable, TokenModel } from "@models/token/token-model";
import { SwapState } from "@states/index";
import { checkGnotPath } from "@utils/common";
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

import { usePool } from "@hooks/pool/data/use-pool";
import { usePoolAddLiquidityConfirmModal } from "@hooks/pool/ui/use-pool-add-liquidity-confirm-modal";
import PoolAddLiquidity, { PriceRangeSummary } from "../../components/pool-add-liquidity/PoolAddLiquidity";
import { makePriceRangesWithApr } from "../../../common/components/select-price-range/select-price-range.utils";
import { resolvePoolAddStartingTick } from "../pool-add-starting-price.utils";

export const SWAP_FEE_TIERS: SwapFeeTierType[] = ["FEE_100", "FEE_500", "FEE_3000", "FEE_10000"];

const PRICE_RANGES: PriceRangeMeta[] = [
  { type: "Active", text: "[-10% / +10%]" },
  { type: "Passive", text: "[-50% / +100%]" },
  { type: "Custom" },
];

const PoolAddLiquidityContainer: React.FC = () => {
  const router = useCustomRouter();
  useRouterBack();
  const [initialized, setInitialized] = useState(false);
  const [swapValue, setSwapValue] = useAtom(SwapState.swap);
  const {
    tokenA: selectedTokenA = null,
    tokenB: selectedTokenB = null,
    type = "EXACT_IN",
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
  const [defaultPrice, setDefaultPrice] = useState<number | null>(null);
  const [priceRangeTypeFromUrl, setPriceRangeTypeFromUrl] = useState<PriceRangeType | null>();
  const [ticksFromUrl, setTickFromUrl] = useState<DefaultTick>();
  const initializedPriceRangeKey = useRef<string>();
  const { getGnotPath } = useGnotToGnot();

  const { openModal: openConnectWalletModal } = useConnectWalletModal();

  const { connected: connectedWallet, account, switchNetwork, isSwitchNetwork } = useWallet();
  const { slippage, changeSlippage } = useSlippage();
  const { tokens, updateTokens, updateBalances, updateTokenPrices } = useTokenData(true);
  const [createOption, setCreateOption] = useState<{
    startTick: number | null;
    isCreate: boolean;
  }>({ isCreate: false, startTick: null });
  const startPrice = createOption.startTick === null ? null : tickToPrice(createOption.startTick);
  const selectPool = useSelectPool({
    tokenA,
    tokenB,
    feeTier: swapFeeTier,
    isCreate: createOption?.isCreate,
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

  const { updatePools } = usePoolData();
  const {
    pools,
    feetierOfLiquidityMap,
    createPool,
    addLiquidity,
    isFetchingPools,
    fetching: isFetchingFeetierOfLiquidityMap,
  } = usePool({ tokenA, tokenB, compareToken: selectPool.compareToken });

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
  ]);

  useEffect(() => {
    updateTokens();
    updateTokenPrices();
  }, []);

  const selectSwapFeeTier = useCallback(
    (swapFeeTier: SwapFeeTierType) => {
      setSwapFeeTier(swapFeeTier);
      const existsSwapFeeTiers = pools.map(pool => makeSwapFeeTier(pool.fee));
      const existPool = existsSwapFeeTiers.includes(swapFeeTier);

      setCreateOption(prev => ({
        isCreate: !existPool,
        startTick: existPool ? null : prev.startTick,
      }));
    },
    [pools],
  );

  const changePriceRange = useCallback((priceRange: PriceRangeMeta) => {
    setPriceRange(priceRange);
    if (priceRange.type !== "Custom") {
      selectPool.setIsChangeMinMax(false);
      selectPool.setFullRange(false);
    }
  }, []);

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
      setSwapValue(prev => ({
        tokenA: prev.tokenB?.symbol === token.symbol ? prev.tokenB : token,
        tokenB: prev.tokenB?.symbol === token.symbol ? prev.tokenA : prev.tokenB,
        type: type,
      }));
    },
    [type],
  );

  const changeTokenB = useCallback(
    (token: TokenModel) => {
      if (!isTokenTradable(token)) {
        return;
      }
      setSwapValue(prev => ({
        tokenB: prev.tokenA?.symbol === token.symbol ? prev.tokenA : token,
        tokenA: prev.tokenA?.symbol === token.symbol ? prev.tokenB : prev.tokenA,
        type: type,
      }));
    },
    [type],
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

      if (/^0\.0(?:0*)$/.test(amount) || amount.toString() === "0") {
        tokenBAmountInput.changeAmount("0");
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
        return;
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
        return;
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

      if (!amount || amount === "0") {
        tokenBAmountInput.changeAmount("0");
        return;
      }

      updateTokenBAmountByTokenA(amount);
    },
    [tokenAAmountInput.changeAmount, tokenBAmountInput.changeAmount, updateTokenBAmountByTokenA],
  );

  const changeTokenBAmount = useCallback(
    (amount: string) => {
      tokenBAmountInput.changeAmount(amount);
      setExactType("EXACT_OUT");

      if (!amount || amount === "0") {
        tokenAAmountInput.changeAmount("0");
        return;
      }

      updateTokenAAmountByTokenB(amount);
    },
    [tokenAAmountInput.changeAmount, tokenBAmountInput.changeAmount, updateTokenAAmountByTokenB],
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
    updatePools();
    updateTokenPrices();

    return () =>
      setSwapValue({
        tokenA: null,
        tokenB: null,
        type: "EXACT_IN",
        tokenBAmount: "",
        tokenAAmount: "",
        isEarnChanged: false,
        isReverted: false,
        isKeepToken: false,
      });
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

      const { tickLower, tickUpper, price_range_type } = router.query;
      if (price_range_type) {
        setPriceRangeTypeFromUrl(price_range_type as PriceRangeType);
        setPriceRange(PRICE_RANGES.find(item => item.type === (price_range_type ?? "Passive")) ?? null);
      }
      setTickFromUrl({
        tickLower: tickLower ? tickToPrice(Number(tickLower)) : undefined,
        tickUpper: tickUpper ? tickToPrice(Number(tickUpper)) : undefined,
      });

      const poolPath = router.getPoolPath() || "";
      const splitPath: string[] = poolPath.split(":") || [];
      const currentTokenA =
        tokens.find((token: TokenModel) => token.path === splitPath[0] && isTokenTradable(token)) || null;
      const currentTokenB =
        tokens.find((token: TokenModel) => token.path === splitPath[1] && isTokenTradable(token)) || null;
      const feeTier = makeSwapFeeTier(splitPath[2]);
      setSwapFeeTier(feeTier);
      setSwapValue(prev => ({
        ...prev,
        tokenA: currentTokenA
          ? {
              ...currentTokenA,
              path: getGnotPath(currentTokenA).path,
              wrappedPath: getGnotPath(currentTokenA).wrappedPath,
              name: getGnotPath(currentTokenA).name,
              symbol: getGnotPath(currentTokenA).symbol,
              displaySymbol: getGnotPath(currentTokenA).displaySymbol,
              logoURI: getGnotPath(currentTokenA).logoURI,
            }
          : null,
        tokenB: currentTokenB
          ? {
              ...currentTokenB,
              path: getGnotPath(currentTokenB).path,
              wrappedPath: getGnotPath(currentTokenB).wrappedPath,
              name: getGnotPath(currentTokenB).name,
              symbol: getGnotPath(currentTokenB).symbol,
              displaySymbol: getGnotPath(currentTokenB).displaySymbol,
              logoURI: getGnotPath(currentTokenB).logoURI,
            }
          : null,
      }));
      return;
    }
  }, [initialized, router, tokenA?.path, tokenB?.path, tokens]);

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
      const priceOfMaxLiquidity = [...pools].sort((p1, p2) => Number(p2.tvl) - Number(p1.tvl)).at(0)?.price ?? null;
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

  const changeStartingPrice = useCallback(
    (price: string) => {
      if (price === "" || !tokenA || !tokenB) {
        setCreateOption(prev => ({
          ...prev,
          startTick: null,
          isCreate: prev?.isCreate ? true : false,
        }));
        return;
      }
      const startTick = resolvePoolAddStartingTick(price, tokenA, tokenB, selectPool.tickSpacing);
      if (startTick === null) {
        setCreateOption(prev => ({
          ...prev,
          startTick: null,
          isCreate: prev?.isCreate ? true : false,
        }));
        return;
      }
      setCreateOption({
        isCreate: true,
        startTick,
      });
    },
    [selectPool.tickSpacing, tokenA, tokenB],
  );

  const handleSwapValue = useCallback(() => {
    const tempTokenA = swapValue.tokenA;
    const tempTokenB = swapValue.tokenB;
    setSwapValue({
      ...swapValue,
      tokenA: tempTokenB,
      tokenB: tempTokenA,
      isEarnChanged: true,
      isReverted: true,
      isKeepToken: !isKeepToken,
    });
  }, [swapValue, setSwapValue, isKeepToken]);

  useEffect(() => {
    if (selectPool.isChangeMinMax) {
      setPriceRange({ type: "Custom" });
    }
  }, [selectPool.isChangeMinMax]);

  useEffect(() => {
    selectPool.setIsChangeMinMax(priceRange?.type === "Custom");
  }, [priceRange?.type]);

  useEffect(() => {
    if (!swapFeeTier || !tokenA || !tokenB || swapFeeTier === "NONE") {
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
  }, [swapFeeTier, pools, priceRanges, tokenA, tokenB, priceRangeTypeFromUrl]);

  useEffect(() => {
    const query = {
      [QUERY_PARAMETER.POOL_PATH]: router.getPoolPath(),
      price_range_type: priceRange?.type,
      tickLower:
        selectPool.minPosition !== null && swapFeeTier ? priceToBoundedTick(selectPool.minPosition, swapFeeTier) : null,
      tickUpper:
        selectPool.maxPosition !== null && swapFeeTier ? priceToBoundedTick(selectPool.maxPosition, swapFeeTier) : null,
    };
    if (tokenA?.path && tokenB?.path) {
      replaceRouteUrlWithoutNavigation(PAGE_PATH.POOL_ADD, makeRouteUrl(PAGE_PATH.POOL_ADD, query));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectPool.minPosition, selectPool.maxPosition, priceRange?.type, swapFeeTier]);

  const showDim = useMemo(() => {
    return !!(tokenA && tokenB && selectPool.isCreate && createOption.startTick === null);
  }, [selectPool.isCreate, tokenA, tokenB, createOption.startTick]);

  const isLoadingSelectFeeTier = useMemo(() => {
    return isFetchingFeetierOfLiquidityMap || isFetchingPools || isLoadingCommon;
  }, [isFetchingFeetierOfLiquidityMap, isFetchingPools, isLoadingCommon]);

  const isLoadingSelectPriceRange = useMemo(() => {
    return isFetchingPools || isLoadingCommon;
  }, [isFetchingPools, isLoadingCommon]);

  return (
    <PoolAddLiquidity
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
      isEarnAdd={false}
      connected={connectedWallet}
      slippage={slippage}
      changeSlippage={changeSlippage}
      selectPool={selectPool}
      changeStartingPrice={changeStartingPrice}
      createOption={{
        isCreate: createOption?.isCreate || false,
        startPrice,
      }}
      handleSwapValue={handleSwapValue}
      isKeepToken={isKeepToken}
      setPriceRange={type => setPriceRange(PRICE_RANGES.find(item => item.type === type) ?? null)}
      defaultTicks={ticksFromUrl}
      resetPriceRangeTypeTarget={priceRangeTypeFromUrl ?? "Passive"}
      showDim={showDim}
      isLoadingSelectFeeTier={isLoadingSelectFeeTier}
      isLoadingSelectPriceRange={isLoadingSelectPriceRange}
    />
  );
};

export default PoolAddLiquidityContainer;
