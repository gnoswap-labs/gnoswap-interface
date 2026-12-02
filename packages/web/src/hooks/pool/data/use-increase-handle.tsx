import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PriceRangeMeta, RANGE_STATUS_OPTION, SwapFeeTierInfoMap, SwapFeeTierMaxPriceRangeMap } from "@constants/option.constant";
import { TransactionMessage } from "@common/clients/wallet-client/protocols";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useSlippage } from "@hooks/common/use-slippage";
import { useSelectPool } from "@hooks/pool/data/use-select-pool";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useTokenAmountInput } from "@hooks/token/data/use-token-amount-input";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TokenModel } from "@models/token/token-model";
import { IncreaseState } from "@states/index";
import { checkGnotPath } from "@utils/common";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { makeDisplayPrice } from "@utils/pool-utils";
import type { ReadyPoolState } from "@utils/pool-state-utils";
import {
  getDepositAmountsByAmountA,
  getDepositAmountsByAmountB,
  isEndTickBy,
  makeSwapFeeTier,
  tickToPrice,
  tickToPriceStr,
} from "@utils/swap-utils";
import { makeDisplayTokenAmountString, makeRawTokenAmount, withTokenRouteMetadata } from "@utils/token-utils";

export interface IPriceRange {
  tokenARatioStr: string;
  tokenBRatioStr: string;
  feeBoost: string;
}

export type INCREASE_BUTTON_TYPE = "ENTER_AMOUNT" | "INCREASE_LIQUIDITY" | "INSUFFICIENT_BALANCE";

const INCREASE_DEADLINE_SEC = 60 * 5;

export const useIncreaseHandle = () => {
  const router = useCustomRouter();
  const { positionRepository } = useGnoswapContext();
  const [selectedPosition, setSelectedPosition] = useAtom(IncreaseState.selectedPosition);
  const poolPath = router.getPoolPath();
  const positionId = router.getPositionId();
  const { getGnotPath } = useGnotToGnot();
  const { slippage, changeSlippage } = useSlippage();
  const [priceRange, setPriceRange] = useState<PriceRangeMeta | null>({
    type: "Custom",
  });

  const { positions, refetch: refetchPositions } = usePositionData({
    poolPath,
  });

  useEffect(() => {
    if (!selectedPosition && positions.length > 0 && positionId) {
      const position = positions.find(position => position.lpTokenId.toString() === positionId);

      if (!position) {
        router.movePageWithPoolPath("POOL", poolPath || "");
        return;
      }

      setSelectedPosition(position);
    }
  }, [selectedPosition, positions, positionId, poolPath]);

  const { connected, account, loadingConnect } = useWallet();
  const { tokens, isFetched: isFetchedTokens } = useTokenData(true);
  const minPriceStr = useMemo(() => {
    if (!selectedPosition) return "-";
    const isEndTick = isEndTickBy(selectedPosition?.tickLower, selectedPosition?.pool.fee);
    const minPrice = tickToPriceStr(selectedPosition?.tickLower, { isEnd: isEndTick });
    if (minPrice === "0" || minPrice === "∞") return minPrice;

    return `${makeDisplayPrice(tickToPrice(selectedPosition.tickLower), selectedPosition.pool.tokenA, selectedPosition.pool.tokenB)}`;
  }, [selectedPosition]);

  const maxPriceStr = useMemo(() => {
    if (!selectedPosition) return "-";
    const isEndTick = isEndTickBy(selectedPosition?.tickUpper, selectedPosition?.pool.fee);

    const maxPrice = tickToPriceStr(selectedPosition?.tickUpper, { isEnd: isEndTick });
    if (maxPrice === "0" || maxPrice === "∞") return maxPrice;

    return `${makeDisplayPrice(tickToPrice(selectedPosition.tickUpper), selectedPosition.pool.tokenA, selectedPosition.pool.tokenB)}`;
  }, [selectedPosition]);

  const feeTier = useMemo(() => {
    return selectedPosition ? makeSwapFeeTier(selectedPosition.pool.fee) : null;
  }, [selectedPosition]);

  const tokenA: TokenModel | null = useMemo(() => {
    if (!selectedPosition) return null;
    return {
      ...selectedPosition?.pool.tokenA,
      name: getGnotPath(selectedPosition?.pool.tokenA).name,
      symbol: getGnotPath(selectedPosition?.pool.tokenA).symbol,
      displaySymbol: getGnotPath(selectedPosition?.pool.tokenA).displaySymbol,
      logoURI: getGnotPath(selectedPosition?.pool.tokenA).logoURI,
    };
  }, [selectedPosition?.pool]);

  const tokenB: TokenModel | null = useMemo(() => {
    if (!selectedPosition) return null;
    return {
      ...selectedPosition?.pool.tokenB,
      name: getGnotPath(selectedPosition?.pool.tokenB).name,
      symbol: getGnotPath(selectedPosition?.pool.tokenB).symbol,
      displaySymbol: getGnotPath(selectedPosition?.pool.tokenB).displaySymbol,
      logoURI: getGnotPath(selectedPosition?.pool.tokenB).logoURI,
    };
  }, [selectedPosition?.pool]);

  const inRange = useMemo(() => {
    if (!selectedPosition) return false;
    const { tickLower, tickUpper, pool } = selectedPosition;
    const currentTick = pool.currentTick;
    if (currentTick < tickLower || currentTick > tickUpper) {
      return false;
    }
    return true;
  }, [selectedPosition]);

  const rangeStatus = useMemo(() => {
    return selectedPosition?.closed
      ? RANGE_STATUS_OPTION.NONE
      : inRange
        ? RANGE_STATUS_OPTION.IN
        : RANGE_STATUS_OPTION.OUT;
  }, [selectedPosition, inRange]);

  const aprFee = useMemo(() => {
    if (!selectedPosition) return 0;
    return selectedPosition?.rewards.reduce((acc, item) => acc + Number(item.apr || 0), 0);
  }, [selectedPosition]);

  const selectPool = useSelectPool({
    tokenA,
    tokenB,
    feeTier,
    startPrice: selectedPosition ? tickToPrice(selectedPosition.pool.currentTick) : null,
    isCreate: false,
    options: selectedPosition
      ? {
          tickLower: selectedPosition.tickLower,
          tickUpper: selectedPosition.tickUpper,
        }
      : null,
  });

  const { currentPrice, sqrtPriceX96, poolFromDb, liquidity } = selectPool;

  useEffect(() => {
    if (!selectedPosition?.tickLower || !selectedPosition?.tickUpper || !selectedPosition?.pool.fee || !selectPool)
      return;

    const isLowestTick = isEndTickBy(selectedPosition?.tickLower, selectedPosition?.pool.fee);

    const isHighestTick = isEndTickBy(selectedPosition?.tickUpper, selectedPosition?.pool.fee);

    selectPool.setCompareToken(tokenA);

    if (isLowestTick && isHighestTick) {
      selectPool.selectFullRange();
    }

    selectPool.setMinPosition(tickToPrice(selectedPosition?.tickLower));
    selectPool.setMaxPosition(tickToPrice(selectedPosition?.tickUpper));
  }, [selectedPosition?.tickLower, selectedPosition?.tickUpper, selectedPosition?.pool.fee, selectPool, tokenA]);

  // Keep inputs visible while pool state is unavailable; quoting still requires a fresh pool state.
  const isDepositTokenA = useMemo(() => {
    if (selectedPosition?.tickUpper === undefined) return false;
    if (!sqrtPriceX96) return true;
    return sqrtPriceX96 < tickToSqrtPriceX96(selectedPosition.tickUpper);
  }, [selectedPosition?.tickUpper, sqrtPriceX96]);

  const isDepositTokenB = useMemo(() => {
    if (selectedPosition?.tickLower === undefined) return false;
    if (!sqrtPriceX96) return true;
    return sqrtPriceX96 > tickToSqrtPriceX96(selectedPosition.tickLower);
  }, [selectedPosition?.tickLower, sqrtPriceX96]);

  const priceRangeSummary: IPriceRange = useMemo(() => {
    let tokenARatioStr = "-";
    let tokenBRatioStr = "-";
    let feeBoost: string | null = null;
    const depositRatio = selectPool.depositRatio;
    if (depositRatio !== null) {
      tokenARatioStr = BigNumber(depositRatio).toFixed(1);
      tokenBRatioStr = BigNumber(100 - depositRatio).toFixed(1);
    }
    feeBoost = selectPool.feeBoost === null ? "-" : `x${selectPool.feeBoost}`;

    return {
      tokenARatioStr,
      tokenBRatioStr,
      feeBoost,
    };
  }, [selectPool.depositRatio, selectPool.feeBoost]);

  const tokenAAmountInput = useTokenAmountInput(tokenA);
  const tokenBAmountInput = useTokenAmountInput(tokenB);
  const [editedSide, setEditedSide] = useState<"A" | "B">("A");
  const { amount: amountA, changeAmount: setAmountA } = tokenAAmountInput;
  const { amount: amountB, changeAmount: setAmountB } = tokenBAmountInput;

  const minPrice = useMemo(() => {
    return selectPool.minPrice ?? SwapFeeTierMaxPriceRangeMap[feeTier ?? "NONE"].minPrice;
  }, [selectPool.minPrice, feeTier]);

  const maxPrice = useMemo(() => {
    return selectPool.maxPrice ?? SwapFeeTierMaxPriceRangeMap[feeTier ?? "NONE"].maxPrice;
  }, [selectPool.maxPrice, feeTier]);

  const changeTokenAAmount = useCallback(
    (amount: string) => {
      setEditedSide("A");
      setAmountA(amount);
    },
    [setAmountA],
  );

  const changeTokenBAmount = useCallback(
    (amount: string) => {
      setEditedSide("B");
      setAmountB(amount);
    },
    [setAmountB],
  );

  const editedAmount = editedSide === "A" ? amountA : amountB;
  const canDepositEditedSide = editedSide === "A" ? isDepositTokenA : isDepositTokenB;
  const pairedAmount = useMemo(() => {
    const orientedSqrt = selectPool.orientedSqrtPriceX96;
    const amount = BigNumber(editedAmount || "0");
    if (
      !canDepositEditedSide || !currentPrice || !orientedSqrt || !tokenA || !tokenB ||
      !amount.isFinite() || !amount.isGreaterThan(0)
    ) {
      return "0";
    }
    const isTokenACompare = checkGnotPath(selectPool.compareToken?.path ?? tokenA.path) === checkGnotPath(tokenA.path);
    const inputIsCompare = (editedSide === "A") === isTokenACompare;
    const inputToken = editedSide === "A" ? tokenA : tokenB;
    const outputToken = editedSide === "A" ? tokenB : tokenA;
    const raw = BigInt(makeRawTokenAmount(inputToken, editedAmount) || "0");
    const amounts = (inputIsCompare ? getDepositAmountsByAmountA : getDepositAmountsByAmountB)(
      currentPrice, orientedSqrt, minPrice, maxPrice, raw,
    );
    return makeDisplayTokenAmountString(outputToken, inputIsCompare ? amounts.amountB : amounts.amountA) ?? "0";
  }, [
    canDepositEditedSide,
currentPrice,
selectPool.orientedSqrtPriceX96,
selectPool.compareToken?.path,
    tokenA,
tokenB,
editedAmount,
editedSide,
minPrice,
maxPrice,
  ]);

  const displayedPair = editedSide === "A" ? amountB : amountA;
  const setDisplayedPair = editedSide === "A" ? setAmountB : setAmountA;
  useEffect(() => {
    if (displayedPair !== pairedAmount) setDisplayedPair(pairedAmount);
  }, [displayedPair, pairedAmount, setDisplayedPair]);

  // Bind the visible amounts to the query values that produced them, not a new cache read.
  const quotePoolPath = selectedPosition?.poolPath;
  const pairIsReady =
    !!currentPrice && canDepositEditedSide && BigNumber(editedAmount || "0").isGreaterThan(0) && displayedPair === pairedAmount;
  const quotedPoolState = useMemo<ReadyPoolState | null>(() => {
    if (!quotePoolPath || !poolFromDb || liquidity === undefined || !sqrtPriceX96 || !pairIsReady) return null;
    return {
      poolPath: quotePoolPath,
      price: poolFromDb.price,
      currentTick: poolFromDb.currentTick,
      liquidity,
      sqrtPriceX96,
    };
  }, [quotePoolPath, poolFromDb, liquidity, sqrtPriceX96, pairIsReady]);

  /**
   * Builds the messages an increase of `rawAmount` on one side would broadcast.
   *
   * The paired amount is derived the same way the inputs derive it, so the
   * simulated transaction deposits the pair the user would actually send —
   * which decides how many ticks get initialized, and with them the storage.
   */
  const makeMaxAmountMessages = useCallback(
    (deposited: "A" | "B") =>
      async (rawAmount: string): Promise<TransactionMessage[]> => {
        if (
          !selectedPosition ||
          !selectPool.currentPrice ||
          !tokenA ||
          !tokenB ||
          !selectPool.orientedSqrtPriceX96 ||
          !account?.address ||
          !isFetchedTokens
        ) {
          return [];
        }

        const isTokenACompare = checkGnotPath(selectPool.compareToken?.path ?? tokenA.path) === checkGnotPath(tokenA.path);
        const orientedSqrt = selectPool.orientedSqrtPriceX96;
        const depositIsCompare = (deposited === "A") === isTokenACompare;
        const pairAmounts = (depositIsCompare ? getDepositAmountsByAmountA : getDepositAmountsByAmountB)(
          selectPool.currentPrice, orientedSqrt, minPrice, maxPrice, BigInt(rawAmount),
        );
        const pairedRaw = depositIsCompare ? pairAmounts.amountB : pairAmounts.amountA;
        const rawAmountA = deposited === "A" ? rawAmount : pairedRaw.toString();
        const rawAmountB = deposited === "B" ? rawAmount : pairedRaw.toString();

        return positionRepository.makeIncreaseLiquidityMessages({
          lpTokenId: selectedPosition.lpTokenId,
          tokenA: withTokenRouteMetadata(tokenA, tokens),
          tokenB: withTokenRouteMetadata(tokenB, tokens),
          tokenAAmount: makeDisplayTokenAmountString(tokenA, rawAmountA) ?? "0",
          tokenBAmount: makeDisplayTokenAmountString(tokenB, rawAmountB) ?? "0",
          slippage,
          caller: account.address,
          deadline: (Math.floor(Date.now() / 1000) + INCREASE_DEADLINE_SEC).toString(),
        });
      },
    [
      selectedPosition,
      tokenA,
      tokenB,
      sqrtPriceX96,
      account?.address,
      isFetchedTokens,
      selectPool,
      minPrice,
      maxPrice,
      positionRepository,
      tokens,
      slippage,
    ],
  );

  /**
   * What the messages above were built from that the amount inputs do not
   * show. Changing the range or the slippage changes what the deposit costs,
   * so a MAX still in flight no longer answers the position on screen.
   */
  const maxAmountDependsOn = useMemo(
    () => [selectedPosition?.id, selectPool.currentPrice, sqrtPriceX96, selectPool.compareToken?.path, minPrice, maxPrice, slippage],
    [selectedPosition?.id, selectPool.currentPrice, sqrtPriceX96, selectPool.compareToken?.path, minPrice, maxPrice, slippage],
  );

  const buttonType: INCREASE_BUTTON_TYPE = useMemo(() => {
    if (
      !quotedPoolState ||
      (isDepositTokenA && !BigNumber(tokenAAmountInput.amount || "0").isGreaterThan(0)) ||
      (isDepositTokenB && !BigNumber(tokenBAmountInput.amount || "0").isGreaterThan(0))
    ) {
      return "ENTER_AMOUNT";
    }

    if (
      (isDepositTokenA &&
        !!tokenA &&
        BigNumber(tokenAAmountInput.amount).isGreaterThan(tokenAAmountInput.balance.replace(/,/g, ""))) ||
      (isDepositTokenB &&
        !!tokenB &&
        BigNumber(tokenBAmountInput.amount).isGreaterThan(tokenBAmountInput.balance.replace(/,/g, "")))
    ) {
      return "INSUFFICIENT_BALANCE";
    }

    return "INCREASE_LIQUIDITY";
  }, [quotedPoolState, isDepositTokenA, isDepositTokenB, tokenA, tokenB, tokenAAmountInput, tokenBAmountInput]);

  const loading = useMemo(() => {
    return (
      !selectedPosition ||
      (!sqrtPriceX96 && selectPool.renderState() === "LOADING") ||
      selectedPosition?.tickUpper === undefined ||
      selectedPosition?.tickLower === undefined
    );
  }, [selectedPosition, sqrtPriceX96, selectPool.renderState]);

  const changePriceRange = useCallback((priceRange: PriceRangeMeta) => {
    setPriceRange(priceRange);
  }, []);

  useEffect(() => {
    if (!["done", "error", "failure"].includes(loadingConnect)) {
      return;
    }

    if (!account && poolPath) {
      router.push(`/earn/pool/${poolPath}`);
    }
  }, [account, poolPath, loadingConnect]);

  return {
    loading,
    tokenA,
    tokenB,
    fee: SwapFeeTierInfoMap[feeTier || "NONE"].fee,
    maxPriceStr,
    minPriceStr,
    rangeStatus,
    aprFee,
    priceRangeSummary,
    connected,
    tokenAAmountInput,
    tokenBAmountInput,
    changeTokenAAmount,
    changeTokenBAmount,
    slippage,
    changeSlippage,
    buttonType,
    quotedPoolState,
    selectPool,
    priceRange,
    changePriceRange,
    selectedPosition,
    isDepositTokenA,
    isDepositTokenB,
    refetchPositions,
    makeMaxAmountMessages,
    maxAmountDependsOn,
  };
};
