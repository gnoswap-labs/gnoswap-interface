import BigNumber from "bignumber.js";
import React, { useCallback, useMemo, useState } from "react";
import { cx } from "@emotion/css";

import { isAmount } from "@common/utils/data-check-util";
import IconSwapArrowDown from "@components/common/icons/IconSwapArrowDown";
import SelectPairButton from "@components/common/select-pair-button/SelectPairButton";
import SwapCardContentDetail from "@components/swap/swap-card-content-detail/SwapCardContentDetail";
import { PriceImpactStatus, SwapRateAction } from "@hooks/swap/data/use-swap-handler";
import { SwapRouteInfo } from "@models/swap/swap-route-info";
import { SwapSummaryInfo } from "@models/swap/swap-summary-info";
import { SwapTokenInfo } from "@models/swap/swap-token-info";
import { TokenModel } from "@models/token/token-model";
import { formatPriceImpact } from "@utils/string-utils";

import {
  ContentWrapper,
  PriceImpactWrapper,
  PriceInfoWrapper,
  SwapDetailSectionWrapper,
} from "./SwapCardContent.styles";
import IconWallet from "@components/common/icons/IconWallet";
import { useTranslation } from "react-i18next";
import { MaxNativeAmountParams, useMaxNativeAmount } from "@hooks/gas";
import { useTokenBalancesDisplay } from "@hooks/token/ui/use-token-balance-display";
import PriceWarning from "@components/common/price-warning/PriceWarning";
import { useTokenPriceInfo } from "@hooks/token/data/use-token-price-info";

interface ContentProps {
  swapTokenInfo: SwapTokenInfo;
  swapSummaryInfo: SwapSummaryInfo | null;
  swapRouteInfos: SwapRouteInfo[];
  additionalTokenATokens?: TokenModel[];
  additionalTokenBTokens?: TokenModel[];
  changeTokenA: (token: TokenModel) => void;
  changeTokenAAmount: (value: string, none?: boolean) => void;
  changeTokenB: (token: TokenModel) => void;
  changeTokenBAmount: (value: string, none?: boolean) => void;
  switchSwapDirection: () => void;
  resetEstimatedLiquidity: () => void;
  connectedWallet: boolean;
  isLoading: boolean;
  setSwapRateAction: (type: SwapRateAction) => void;
  isSwitchNetwork: boolean;
  priceImpactStatus: PriceImpactStatus;
  isSameToken: boolean;
  isRefetching: boolean;
  makeMaxAmountMessages?: MaxNativeAmountParams["makeMessages"];
}

const SwapCardContent: React.FC<ContentProps> = ({
  swapTokenInfo,
  swapSummaryInfo,
  swapRouteInfos,
  additionalTokenATokens,
  additionalTokenBTokens,
  changeTokenA,
  changeTokenAAmount,
  changeTokenB,
  changeTokenBAmount,
  switchSwapDirection,
  connectedWallet,
  isLoading,
  setSwapRateAction,
  priceImpactStatus,
  isSameToken,
  resetEstimatedLiquidity,
  isRefetching,
  makeMaxAmountMessages,
}) => {
  const { t } = useTranslation();
  // The section highlights while its own field has focus. `:focus-within` used
  // to do this, but it also fired for the MAX button sitting inside.
  const [focusedField, setFocusedField] = useState<"A" | "B" | null>(null);
  const { getMaxAmount, loading: loadingMaxAmount, pendingBalance } = useMaxNativeAmount({
    token: swapTokenInfo.tokenA,
    amount: swapTokenInfo.tokenAAmount,
    // Neither the output token nor the balance reaches the input field, yet
    // both decide what the swap costs: the output picks the route, and the
    // balance is what the answer was subtracted from.
    dependsOn: [swapTokenInfo.tokenB?.path, swapTokenInfo.tokenABalance],
  });

  const tokenA = swapTokenInfo.tokenA;
  const tokenB = swapTokenInfo.tokenB;
  const direction = swapSummaryInfo?.swapDirection;

  const digitRegex = useMemo(() => /^0+(?=\d)|(\.\d*)$/g, []);

  const { tokenA: balanceADisplay, tokenB: balanceBDisplay } = useTokenBalancesDisplay(
    swapTokenInfo.tokenABalance,
    swapTokenInfo.tokenBBalance,
    connectedWallet,
  );

  const onChangeTokenAAmount = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      if (value === "") {
        changeTokenAAmount("", true);
      }
      if (value !== "" && !isAmount(value)) return;
      changeTokenAAmount(value.replace(digitRegex, "$1"));
    },
    [changeTokenAAmount, digitRegex],
  );

  const onChangeTokenBAmount = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      if (value === "") {
        changeTokenBAmount("", true);
      }
      if (value !== "" && !isAmount(value)) return;
      changeTokenBAmount(value.replace(digitRegex, "$1"));
    },
    [changeTokenBAmount, digitRegex],
  );

  const handleAutoFillTokenA = useCallback(async () => {
    if (!connectedWallet) return;

    resetEstimatedLiquidity();

    // GNOT pays for the swap out of the same balance, so the whole balance is
    // never swappable. getMaxAmount keeps the full precision of the balance,
    // which parseFloat would lose past ~16 significant digits.
    const spendable = await getMaxAmount({
      balance: swapTokenInfo.tokenABalance,
      makeMessages: makeMaxAmountMessages,
    });
    // Null once the field has moved on: another token, or the user typing.
    if (spendable === null) return;

    changeTokenAAmount(spendable);
  }, [changeTokenAAmount, connectedWallet, getMaxAmount, makeMaxAmountMessages, resetEstimatedLiquidity, swapTokenInfo, tokenA]);

  const isShowInfoSection = useMemo(() => {
    return (
      !!(swapSummaryInfo && !!Number(swapTokenInfo.tokenAAmount) && !!Number(swapTokenInfo.tokenBAmount)) || isLoading
    );
  }, [swapSummaryInfo, swapTokenInfo, isLoading]);

  const tokenAAmount = useMemo(() => {
    if (swapTokenInfo.tokenAAmount.includes("e")) {
      return BigNumber(swapTokenInfo.tokenAAmount).toFixed(tokenA?.decimals ?? 0);
    }

    return swapTokenInfo.tokenAAmount;
  }, [swapTokenInfo.tokenAAmount, tokenA?.decimals]);

  const tokenBAmount = useMemo(() => {
    if (swapTokenInfo.tokenBAmount.includes("e")) {
      return BigNumber(swapTokenInfo.tokenBAmount).toFixed(tokenB?.decimals ?? 0);
    }

    return swapTokenInfo.tokenBAmount;
  }, [swapTokenInfo.tokenBAmount, tokenB?.decimals]);

  /**
   * Ensure tokenABalance is a valid value (not empty (“-”) or zero)
   * Note: Consider using includes when you have more than 3 comparisons
   * return !(["-", "0", "undefined"].includes(swapTokenInfo.tokenABalance));
   */
  const hasTokenABalance = useMemo(() => {
    return swapTokenInfo.tokenABalance !== "-" && swapTokenInfo.tokenABalance !== "0";
  }, [swapTokenInfo.tokenABalance]);

  const showPriceImpact = useMemo(
    () => !isLoading && !!swapSummaryInfo?.priceImpact && swapRouteInfos.length > 0,
    [isLoading, swapRouteInfos.length, swapSummaryInfo?.priceImpact],
  );

  const isLoadingTokenA = useMemo(() => {
    return (isLoading && direction !== "EXACT_IN") || (isRefetching && direction === "EXACT_OUT");
  }, [isLoading, direction, isRefetching]);

  const isLoadingTokenB = useMemo(() => {
    return (isLoading || isRefetching) && direction === "EXACT_IN";
  }, [isLoading, direction, isRefetching]);

  const { priceStyle: tokenAPriceStyle, shouldShowPriceWarning: tokenAShouldShowPriceWarning } = useTokenPriceInfo({
    priceGradeType: swapTokenInfo.tokenAPriceGrade,
  });
  const { priceStyle: tokenBPriceStyle, shouldShowPriceWarning: tokenBShouldShowPriceWarning } = useTokenPriceInfo({
    priceGradeType: swapTokenInfo.tokenBPriceGrade,
  });

  return (
    <ContentWrapper>
      <div className={cx("first-section", { "is-focused": focusedField === "A" })}>
        <div className="amount-container">
          <input
            id={tokenA?.priceID}
            className={cx("amount-text", { "text-opacity": isLoadingTokenA, "amount-pending": !!pendingBalance })}
            aria-busy={isLoadingTokenA || !!pendingBalance}
            // While the reserve is being measured the whole balance stands in
            // as a placeholder: the answer is that, less what it costs to send.
            value={pendingBalance ? "" : tokenAAmount}
            onChange={onChangeTokenAAmount}
            onFocus={() => setFocusedField("A")}
            onBlur={() => setFocusedField(null)}
            placeholder={pendingBalance ?? "0"}
            autoComplete={"off"}
            spellCheck={"false"}
            inputMode={"decimal"}
          />
          <div className="token-selector">
            <SelectPairButton
              token={tokenA}
              changeToken={changeTokenA}
              additionalTokens={additionalTokenATokens}
              tradableOnly
            />
          </div>
        </div>
        <div className="amount-info">
          <span
            className={cx("price-text", tokenAPriceStyle.className, { "text-opacity": isLoadingTokenA })}
            aria-busy={isLoadingTokenA}
          >
            {swapTokenInfo.tokenAUSDStr}
            {tokenAShouldShowPriceWarning && swapTokenInfo.tokenAAmount && <PriceWarning type="PRICE" />}
          </span>
          <div className="balance-wrapper">
            {connectedWallet && <IconWallet />}
            <span className={`balance-text ${tokenA && connectedWallet && "balance-text-disabled"}`}>
              {balanceADisplay}
            </span>
            {hasTokenABalance && (
              <button className="balance-max-button" onClick={handleAutoFillTokenA} disabled={loadingMaxAmount}>
                <span className="max-badge">{t("common:max")}</span>
              </button>
            )}
          </div>
        </div>
        <div className="arrow">
          <div className="shape" onClick={switchSwapDirection}>
            <IconSwapArrowDown className="shape-icon" />
          </div>
        </div>
      </div>
      <div className={cx("second-section", { "is-focused": focusedField === "B" })}>
        <div className="amount-container">
          <input
            id={tokenB?.priceID}
            className={cx("amount-text", { "text-opacity": isLoadingTokenB, "amount-pending": !!pendingBalance })}
            aria-busy={isLoadingTokenB || !!pendingBalance}
            value={pendingBalance ? "" : tokenBAmount}
            onChange={onChangeTokenBAmount}
            onFocus={() => setFocusedField("B")}
            onBlur={() => setFocusedField(null)}
            placeholder={pendingBalance ? tokenBAmount || "0" : "0"}
            autoComplete={"off"}
            spellCheck={"false"}
            inputMode={"decimal"}
          />
          <div className="token-selector">
            <SelectPairButton
              token={tokenB}
              changeToken={changeTokenB}
              additionalTokens={additionalTokenBTokens}
              tradableOnly
            />
          </div>
        </div>
        <div className="amount-info">
          <PriceInfoWrapper>
            <span
              className={cx("price-text second-price-text", tokenBPriceStyle.className, {
                "text-opacity": isLoadingTokenB,
              })}
            >
              {swapTokenInfo.tokenBUSDStr}
              {tokenBShouldShowPriceWarning && swapTokenInfo.tokenBAmount && <PriceWarning type="PRICE" />}
            </span>
            {showPriceImpact && (
              <PriceImpactWrapper priceImpact={priceImpactStatus}>
                {formatPriceImpact(swapSummaryInfo?.priceImpact || 0)}
              </PriceImpactWrapper>
            )}
          </PriceInfoWrapper>
          <div className="balance-wrapper">
            {connectedWallet && <IconWallet />}
            <span className={`balance-text ${tokenB && connectedWallet && "balance-text-disabled"}`}>
              {balanceBDisplay}
            </span>
          </div>
        </div>
      </div>
      {!isSameToken && (
        <SwapDetailSectionWrapper>
          {swapSummaryInfo && isShowInfoSection && (
            <SwapCardContentDetail
              swapSummaryInfo={swapSummaryInfo}
              swapRouteInfos={swapRouteInfos}
              isLoading={isLoading}
              setSwapRateAction={setSwapRateAction}
              priceImpactStatus={priceImpactStatus}
              swapTokenInfo={swapTokenInfo}
            />
          )}
        </SwapDetailSectionWrapper>
      )}
    </ContentWrapper>
  );
};

export default SwapCardContent;
