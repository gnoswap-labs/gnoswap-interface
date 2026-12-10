import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useAtom, useStore } from "jotai";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { WalletResponse } from "@common/clients/wallet-client/protocols";
import TransactionConfirmModal from "@components/common/transaction-confirm-modal/TransactionConfirmModal";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";
import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { SwapFeeTierInfoMap, SwapFeeTierMaxPriceRangeMap, SwapFeeTierType } from "@constants/option.constant";
import { MAX_TICK, MIN_TICK } from "@constants/swap.constant";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import useRouter from "@hooks/common/use-custom-router";
import { useReferral } from "@hooks/common/use-referral";
import { SelectPool } from "@hooks/pool/data/use-select-pool";
import { TokenAmountInputModel } from "@hooks/token/data/use-token-amount-input";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isTokenTradable, TokenModel } from "@models/token/token-model";
import { useGetPoolCreationFee } from "@query/pools";
import { DexEvent } from "@repositories/common";
import {
  AddLiquidityFailedResponse,
  AddLiquiditySuccessResponse,
} from "@repositories/pool/response/add-liquidity-response";
import { CreatePoolFailedResponse, CreatePoolSuccessResponse } from "@repositories/pool/response/create-pool-response";
import { getWalletBalanceQuerySnapshot, isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { CommonState } from "@states/index";
import { subscriptFormat } from "@utils/number-utils";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { getReadyPoolState, isSamePoolState, ReadyPoolState, refreshReadyPoolState } from "@utils/pool-state-utils";
import { makeDisplayPrice, makePoolPath } from "@utils/pool-utils";
import { sortTokenPaths } from "@utils/sort-utils";
import { formatTokenExchangeRate } from "@utils/stake-position-utils";
import { priceToNearTick } from "@utils/swap-utils";
import { makeDisplayTokenAmountString } from "@utils/token-utils";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useAddress } from "@hooks/common/use-address";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import PoolAddConfirmModal from "@layouts/pool/pool-add/components/pool-add-confirm-modal/PoolAddConfirmModal";
import { checkGnotPath } from "@utils/common";

export interface EarnAddLiquidityConfirmModalProps {
  tokenA: TokenModel | null;

  tokenB: TokenModel | null;

  tokenAAmountInput: TokenAmountInputModel;

  tokenBAmountInput: TokenAmountInputModel;

  selectPool: SelectPool;

  slippage: number;

  swapFeeTier: SwapFeeTierType | null;

  createPool: (params: {
    tokenAAmount: string;
    tokenBAmount: string;
    swapFeeTier: SwapFeeTierType;
    startTick: number;
    minTick: number;
    maxTick: number;
    slippage: number;
  }) => Promise<WalletResponse<CreatePoolSuccessResponse | CreatePoolFailedResponse> | null>;

  addLiquidity: (params: {
    tokenAAmount: string;
    tokenBAmount: string;
    swapFeeTier: SwapFeeTierType;
    minTick: number;
    maxTick: number;
    slippage: number;
  }) => Promise<WalletResponse<AddLiquiditySuccessResponse | AddLiquidityFailedResponse> | null>;
}
export interface SelectTokenModalModel {
  openAddPositionModal: () => void;
}

function hasRequiredBalances({
  balances,
  creationFee,
  isCreate,
  tokenA,
  tokenB,
  tokenAAmount,
  tokenBAmount,
}: {
  balances: Record<string, string | null>;
  creationFee: string | undefined;
  isCreate: boolean;
  tokenA: TokenModel;
  tokenB: TokenModel;
  tokenAAmount: string;
  tokenBAmount: string;
}): boolean {
  const hasBalance = (token: TokenModel, amount: string) => {
    const required = BigNumber(amount);
    if (!required.isFinite() || required.isNegative()) return false;
    if (required.isZero()) return true;
    const balance = balances[token.path] ?? balances[token.priceID];
    return balance != null && required.isLessThanOrEqualTo(balance);
  };
  if (!hasBalance(tokenA, tokenAAmount) || !hasBalance(tokenB, tokenBAmount)) return false;
  if (!isCreate) return true;
  if (creationFee == null) return false;

  let requiredGns = BigNumber(creationFee).shiftedBy(-GNS_TOKEN.decimals);
  if (tokenA.path === GNS_TOKEN_PATH) requiredGns = requiredGns.plus(tokenAAmount);
  if (tokenB.path === GNS_TOKEN_PATH) requiredGns = requiredGns.plus(tokenBAmount);
  return hasBalance(GNS_TOKEN, requiredGns.toFixed());
}

function toPositionTicks(selectPool: SelectPool, tokenA: TokenModel, tokenB: TokenModel) {
  const minTickMod = Math.abs(MIN_TICK) % selectPool.tickSpacing;
  const maxTickMod = Math.abs(MAX_TICK) % selectPool.tickSpacing;
  let minTick = MIN_TICK + minTickMod;
  let maxTick = MAX_TICK - maxTickMod;

  if (selectPool.minPrice != null && selectPool.maxPrice != null && !selectPool.selectedFullRange) {
    minTick = priceToNearTick(selectPool.minPrice, selectPool.tickSpacing);
    maxTick = priceToNearTick(selectPool.maxPrice, selectPool.tickSpacing);
  }

  /**
   * The selected price range is quoted in the compare token, but a pool always stores
   * ticks based on the sorted token0. When the compare token is token1 (e.g. after flipping
   * the token pair), the prices are inverted, so the ticks have to be inverted back.
   */
  const [firstSortedPath] = [checkGnotPath(tokenA.path), checkGnotPath(tokenB.path)].sort(sortTokenPaths);
  const basePath = checkGnotPath(selectPool.compareToken?.path ?? tokenA.path);
  if (basePath !== firstSortedPath) {
    [minTick, maxTick] = [-maxTick, -minTick];
  }
  return { minTick, maxTick };
}

export const usePoolAddLiquidityConfirmModal = ({
  tokenA,
  tokenB,
  tokenAAmountInput,
  tokenBAmountInput,
  selectPool,
  slippage,
  swapFeeTier,
  createPool,
  addLiquidity,
}: EarnAddLiquidityConfirmModalProps): SelectTokenModalModel => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { enqueueEvent } = useTransactionEventStore();
  const { removeReferrerFromLocalStorage } = useReferral();
  const { account, currentChainId, isSwitchNetwork, walletClient } = useWallet();
  const store = useStore();

  const router = useRouter();
  const { displayBalanceStringMap } = useTokenData(true);
  const { data: creationFee, refetch: refetchGetPoolCreationFee } = useGetPoolCreationFee();
  const balanceQuerySnapshot = getWalletBalanceQuerySnapshot(queryClient, account, tokenA?.path, tokenB?.path);
  const currentWallet = useRef({ account, isSwitchNetwork, displayBalanceStringMap, creationFee, balanceQuerySnapshot });
  currentWallet.current = { account, isSwitchNetwork, displayBalanceStringMap, creationFee, balanceQuerySnapshot };
  const confirmationInFlightRef = useRef(false);

  // Refetch functions
  const { address } = useAddress();
  const { updateBalances } = useTokenData(true);

  const [openedModal, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  function depositAmount(input: TokenAmountInputModel) {
    const { depositAvailability, compareToken } = selectPool;
    if (!depositAvailability || compareToken?.path === undefined) return "0";
    const isBase = checkGnotPath(compareToken.path) === checkGnotPath(input.token?.path ?? "");
    return (isBase ? depositAvailability.base : depositAvailability.quote) ? input.amount : "0";
  }
  const tokenAAmount = depositAmount(tokenAAmountInput);
  const tokenBAmount = depositAmount(tokenBAmountInput);

  function formatPriceDisplay(price: number, baseToken: TokenModel, quoteToken: TokenModel) {
    if (price === null || BigNumber(Number(price)).isNaN() || !swapFeeTier) {
      return "-";
    }

    const { maxPrice } = SwapFeeTierMaxPriceRangeMap[swapFeeTier];

    const displayPrice = BigNumber(makeDisplayPrice(price, baseToken, quoteToken));
    const currentValue = displayPrice.toNumber();
    const maxPriceWithRatio = BigNumber(maxPrice)
      .shiftedBy(baseToken.decimals - quoteToken.decimals)
      .toNumber();

    if (currentValue < 1 && currentValue !== 0) {
      return subscriptFormat(displayPrice.toFixed());
    }

    if (currentValue / maxPriceWithRatio > 0.9) {
      return "∞";
    }

    return formatTokenExchangeRate(displayPrice.toFixed(), {
      maxSignificantDigits: 6,
      minLimit: 0.000001,
    });
  }

  function getPriceRangeInfo() {
    if (!selectPool) {
      return null;
    }
    if (!tokenA || !tokenB || selectPool.currentPrice === null) {
      return null;
    }

    const isTokenABase = selectPool.compareToken?.path === tokenA.path;
    const baseToken = isTokenABase ? tokenA : tokenB;
    const quoteToken = isTokenABase ? tokenB : tokenA;
    const tokenASymbol = baseToken.displaySymbol || "";
    const tokenBSymbol = quoteToken.displaySymbol || "";
    const rawCurrentPrice = selectPool.currentPrice;
    const currentPrice = `${makeDisplayPrice(rawCurrentPrice, baseToken, quoteToken)}`;
    if (selectPool.selectedFullRange) {
      return {
        currentPrice,
        inRange: true,
        minPrice: "0",
        maxPrice: "∞",
        priceLabelMin: `1 ${tokenASymbol} = 0 ${tokenBSymbol}`,
        priceLabelMax: `1 ${tokenASymbol} = ∞ ${tokenBSymbol}`,
        feeBoost: "x1",
        estimatedAPR: "N/A",
      };
    }

    const { minPrice } = SwapFeeTierMaxPriceRangeMap[selectPool.feeTier || "NONE"];
    let minPriceStr = "0.0000";
    let maxPriceStr = "0.0000";
    if (selectPool.minPrice && selectPool.minPrice > minPrice) {
      minPriceStr = formatPriceDisplay(selectPool.minPrice, baseToken, quoteToken);
    }
    if (selectPool.maxPrice) {
      maxPriceStr = formatPriceDisplay(selectPool.maxPrice, baseToken, quoteToken);
    }
    const feeBoost = selectPool.feeBoost === null ? "-" : `x${selectPool.feeBoost}`;

    let inRange = true;
    if (!selectPool.maxPrice || BigNumber(selectPool.maxPrice).isLessThan(rawCurrentPrice)) {
      inRange = false;
    }
    if (selectPool.minPrice === null || BigNumber(selectPool.minPrice).isGreaterThan(rawCurrentPrice)) {
      inRange = false;
    }

    return {
      currentPrice,
      inRange,
      minPrice: minPriceStr,
      maxPrice: maxPriceStr,
      priceLabelMin: `1 ${tokenASymbol} = ${minPriceStr} ${tokenBSymbol}`,
      priceLabelMax: `1 ${tokenASymbol} = ${maxPriceStr} ${tokenBSymbol}`,
      feeBoost,
      estimatedAPR: "N/A",
    };
  }

  const close = () => {
    setOpenedModal(false);
    setModalContent(null);
  };

  const moveToBack = () => {
    close();
    const pathName = router.pathname;
    if (pathName === "/earn/add") {
      router.push("/earn");
    } else {
      router.push(router.asPath.replace("/add", ""));
    }
  };

  const beginFeedback = useTxOutcomeFeedback({ event: DexEvent.ADD, onSuccessClose: moveToBack });

  const confirm = async (quotedPoolState: ReadyPoolState | null, isActive: () => boolean) => {
    const { showResult, showPending } = beginFeedback();
    if (!tokenA || !tokenB || !swapFeeTier || !isTokenTradable(tokenA) || !isTokenTradable(tokenB)) {
      return;
    }
    if (selectPool.isCreate && selectPool.startTick == null) return;
    const poolStateBeforeRefresh = selectPool.isCreate
      ? null
      : getReadyPoolState(queryClient, selectPool.poolPath, currentChainId);
    const poolStateAfterRefresh = selectPool.isCreate
      ? null
      : await refreshReadyPoolState(queryClient, selectPool.poolPath, currentChainId);
    if (!isActive()) return;
    if (
      !selectPool.isCreate &&
      (!isSamePoolState(quotedPoolState, poolStateBeforeRefresh) ||
        !isSamePoolState(quotedPoolState, poolStateAfterRefresh))
    ) {
      setOpenedModal(true);
      setModalContent(
        <TransactionConfirmModal
          data={{
            status: "error",
            title: BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED.title,
            description: BROADCAST_ERROR_VALUE.POOL_STATE_CHANGED.description,
          }}
          defaultTitle="Pool Data Changed"
          defaultDescription="The pool data changed after this quote was shown, so it needs to be refreshed. No transaction was submitted. Review the refreshed amounts and confirm again."
          confirm={close}
          close={close}
        />,
      );
      return;
    }
    const latest = currentWallet.current;
    if (
      !account?.address ||
      latest.isSwitchNetwork ||
      latest.account?.address !== account.address ||
      latest.account?.chainId !== account.chainId ||
      !isCurrentWallet(store, account, walletClient)
    ) {
      return;
    }
    const latestBalanceQuerySnapshot = getWalletBalanceQuerySnapshot(queryClient, account, tokenA.path, tokenB.path);
    if (latest.balanceQuerySnapshot.some((value, index) => value !== latestBalanceQuerySnapshot[index])) return;
    if (
      !hasRequiredBalances({
        balances: latest.displayBalanceStringMap,
        creationFee: latest.creationFee,
        isCreate: selectPool.isCreate,
        tokenA,
        tokenB,
        tokenAAmount,
        tokenBAmount,
      })
    ) {
      return;
    }

    const { minTick, maxTick } = toPositionTicks(selectPool, tokenA, tokenB);
    if (!Number.isInteger(minTick) || !Number.isInteger(maxTick)) return;
    const messageData = {
      tokenASymbol: tokenA.displaySymbol,
      tokenBSymbol: tokenB.displaySymbol,
      tokenAAmount: BigNumber(tokenAAmount).decimalPlaces(tokenA.decimals).toFormat(),
      tokenBAmount: BigNumber(tokenBAmount).decimalPlaces(tokenB.decimals).toFormat(),
    };
    showPending(messageData);

    let outcome: TxOutcome;
    try {
      const transaction = selectPool.isCreate
        ? createPool({
            tokenAAmount,
            tokenBAmount,
            minTick,
            maxTick,
            slippage,
            startTick: selectPool.startTick!,
            swapFeeTier,
          })
        : addLiquidity({
            tokenAAmount,
            tokenBAmount,
            minTick,
            maxTick,
            slippage,
            swapFeeTier,
          });
      outcome = toTxOutcome(await transaction);
    } catch {
      outcome = { kind: "error" };
    }

    showResult(outcome, messageData);
    if (outcome.kind === "success") removeReferrerFromLocalStorage();

    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.ADD,
        visibleEmitResult: true,
        checkStakePosition: true,
        formatData: () => messageData,
        ...createPoolMutationRefresh(queryClient, {
          poolPaths: [makePoolPath(tokenA, tokenB, swapFeeTier)],
          chainId: currentChainId,
          address,
          priceChanged: selectPool.isCreate,
          updateBalances,
        }),
      });
    }
  };

  const confirmOnce = (quotedPoolState: ReadyPoolState | null, isActive: () => boolean) => {
    if (confirmationInFlightRef.current || !isActive()) return Promise.resolve();
    confirmationInFlightRef.current = true;
    return confirm(quotedPoolState, isActive).finally(() => {
      confirmationInFlightRef.current = false;
    });
  };

  const openAddPositionModal = () => {
    const priceRangeInfo = getPriceRangeInfo();
    if (!tokenA || !tokenB || !swapFeeTier || !priceRangeInfo || !isTokenTradable(tokenA) || !isTokenTradable(tokenB)) {
      return;
    }
    const quotedPoolState = getReadyPoolState(queryClient, selectPool.poolPath, currentChainId);
    if (!selectPool.isCreate && !quotedPoolState) return;
    const tokenAUsdValue = tokenAAmount === "0" ? "-" : tokenAAmountInput.usdValue;
    const tokenBUsdValue = tokenBAmount === "0" ? "-" : tokenBAmountInput.usdValue;
    const amountInfo = {
      tokenA: {
        info: tokenA,
        amount: tokenAAmount,
        usdPrice: tokenAUsdValue,
      },
      tokenB: {
        info: tokenB,
        amount: tokenBAmount,
        usdPrice: tokenBUsdValue,
      },
      feeRate: SwapFeeTierInfoMap[swapFeeTier].rateStr,
    };

    let totalGnsAmount = BigNumber(makeDisplayTokenAmountString(GNS_TOKEN, creationFee ?? "0") ?? "0");
    const gnsBalance = displayBalanceStringMap[GNS_TOKEN.path] ?? displayBalanceStringMap[GNS_TOKEN.priceID] ?? "0";

    if (tokenA.path === GNS_TOKEN_PATH) {
      totalGnsAmount = totalGnsAmount.plus(tokenAAmount);
    }

    if (tokenB.path === GNS_TOKEN_PATH) {
      totalGnsAmount = totalGnsAmount.plus(tokenBAmount);
    }

    const feeInfo = {
      token: GNS_TOKEN,
      fee: makeDisplayTokenAmountString(GNS_TOKEN, creationFee ?? "0") ?? "0",
      errorMsg: totalGnsAmount.isGreaterThan(gnsBalance)
        ? t("AddPosition:confirmAddModal.info.feeError.InsufBal")
        : undefined,
    };

    // The stored element identifies this opening, even when another dialog replaces it.
    const isActive = (): boolean => store.get(CommonState.openedModal) && store.get(CommonState.modalContent) === modal;
    const modal = (
      <PoolAddConfirmModal
        isPoolCreation={selectPool.isCreate}
        amountInfo={amountInfo}
        priceRangeInfo={priceRangeInfo}
        feeInfo={feeInfo}
        confirm={() => confirmOnce(quotedPoolState, isActive)}
        close={close}
      />
    );
    setOpenedModal(true);
    setModalContent(modal);
  };

  useEffect(() => {
    if (openedModal) {
      refetchGetPoolCreationFee();
    }
  }, [openedModal, refetchGetPoolCreationFee]);

  return {
    openAddPositionModal,
  };
};
