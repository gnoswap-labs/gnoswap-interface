import React, { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { cx } from "@emotion/css";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import IconLink from "@components/common/icons/IconLink";
import IconPolygon from "@components/common/icons/IconPolygon";
import IconSettings from "@components/common/icons/IconSettings";
import IconSwapArrowDown from "@components/common/icons/IconSwapArrowDown";
import SelectPairButton from "@components/common/select-pair-button/SelectPairButton";
import SwapCardContentDetail from "@components/swap/swap-card-content-detail/SwapCardContentDetail";
import { PriceImpactStatus, SwapRateAction } from "@hooks/swap/data/use-swap-handler";
import { SwapRouteInfo } from "@models/swap/swap-route-info";
import { SwapSummaryInfo } from "@models/swap/swap-summary-info";
import { SwapTokenInfo } from "@models/swap/swap-token-info";
import { TokenModel } from "@models/token/token-model";
import { DataTokenInfo } from "@models/token/token-swap-model";
import { useTokenPriceInfo } from "@hooks/token/data/use-token-price-info";

import { CopyTooltip, wrapper } from "./TokenSwap.styles";
import IconWallet from "@components/common/icons/IconWallet";
import { MaxNativeAmountParams, useMaxNativeAmount } from "@hooks/gas";
import { useTokenBalancesDisplay } from "@hooks/token/ui/use-token-balance-display";
import PriceWarning from "@components/common/price-warning/PriceWarning";

export interface TokenSwapProps {
  isSwitchNetwork: boolean;
  connectedWallet: boolean;
  copied: boolean;
  themeKey: "dark" | "light";
  dataTokenInfo: DataTokenInfo;
  isLoading: boolean;
  swapButtonText: string;
  isAvailSwap: boolean;
  swapSummaryInfo: SwapSummaryInfo | null;
  swapRouteInfos: SwapRouteInfo[];
  swapTokenInfo: SwapTokenInfo;
  isRefetching: boolean;
  isSameToken: boolean;
  additionalTokenATokens?: TokenModel[];
  additionalTokenBTokens?: TokenModel[];

  swapNow: () => void;
  handleSetting: () => void;
  handleCopied: () => void;
  connectWallet: () => void;
  changeTokenA: (token: TokenModel) => void;
  changeTokenAAmount: (value: string, none?: boolean) => void;
  changeTokenB: (token: TokenModel) => void;
  changeTokenBAmount: (value: string, none?: boolean) => void;
  switchSwapDirection: () => void;
  switchNetwork: () => void;
  setSwapRateAction: (type: SwapRateAction) => void;
  priceImpactStatus: PriceImpactStatus;
  makeMaxAmountMessages?: MaxNativeAmountParams["makeMessages"];
}

function isAmount(str: string) {
  const regex = /^\d+(\.\d*)?$/;
  return regex.test(str);
}

const TokenSwap: React.FC<TokenSwapProps> = ({
  connectedWallet,
  connectWallet,
  swapNow,
  copied,
  handleCopied,
  themeKey,
  handleSetting,
  switchNetwork,
  isSwitchNetwork,
  dataTokenInfo,
  changeTokenA,
  changeTokenAAmount,
  changeTokenB,
  changeTokenBAmount,
  switchSwapDirection,
  isLoading,
  swapButtonText,
  isAvailSwap,
  swapSummaryInfo,
  swapRouteInfos,
  setSwapRateAction,
  priceImpactStatus,
  swapTokenInfo,
  isRefetching,
  isSameToken,
  additionalTokenATokens,
  additionalTokenBTokens,
  makeMaxAmountMessages,
}) => {
  const { t } = useTranslation();
  // The section highlights while its own field has focus. `:focus-within` used
  // to do this, but it also fired for the MAX button sitting inside.
  const [focusedField, setFocusedField] = useState<"A" | "B" | null>(null);
  const { getMaxAmount, loading: loadingMaxAmount, pendingBalance } = useMaxNativeAmount({
    token: dataTokenInfo.tokenA,
    amount: dataTokenInfo.tokenAAmount,
    // Neither the output token nor the balance reaches the input field, yet
    // both decide what the swap costs: the output picks the route, and the
    // balance is what the answer was subtracted from.
    dependsOn: [dataTokenInfo.tokenB?.path, dataTokenInfo.tokenABalance],
  });
  const tokenA = dataTokenInfo.tokenA;
  const tokenB = dataTokenInfo.tokenB;
  const direction = swapSummaryInfo?.swapDirection;

  const { tokenA: balanceADisplay, tokenB: balanceBDisplay } = useTokenBalancesDisplay(
    dataTokenInfo.tokenABalance,
    dataTokenInfo.tokenBBalance,
    connectedWallet,
  );

  const onChangeTokenAAmount = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      if (value === "") {
        changeTokenAAmount("", true);
      }
      if (value !== "" && !isAmount(value)) return;
      changeTokenAAmount(value.replace(/^0+(?=\d)|(\.\d*)$/g, "$1"));
    },
    [changeTokenAAmount],
  );

  const onChangeTokenBAmount = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      if (value === "") {
        changeTokenBAmount("", true);
      }
      if (value !== "" && !isAmount(value)) return;
      changeTokenBAmount(value.replace(/^0+(?=\d)|(\.\d*)$/g, "$1"));
    },
    [changeTokenBAmount],
  );

  const handleAutoFillTokenA = useCallback(async () => {
    if (!connectedWallet) return;

    // GNOT pays for the swap out of the same balance, so the whole balance is
    // never swappable. getMaxAmount keeps the full precision of the balance,
    // which parseFloat would lose past ~16 significant digits.
    const spendable = await getMaxAmount({
      balance: dataTokenInfo.tokenABalance,
      makeMessages: makeMaxAmountMessages,
    });
    // Null once the field has moved on: another token, or the user typing.
    if (spendable === null) return;

    changeTokenAAmount(spendable);
  }, [changeTokenAAmount, connectedWallet, dataTokenInfo, getMaxAmount, makeMaxAmountMessages, tokenA]);

  /**
   * Ensure tokenABalance is a valid value (not empty (“-”) or zero)
   * Note: Consider using includes when you have more than 3 comparisons
   * return !(["-", "0", "undefined"].includes(swapTokenInfo.tokenABalance));
   */
  const hasTokenABalance = useMemo(() => {
    return swapTokenInfo.tokenABalance !== "-" && swapTokenInfo.tokenABalance !== "0";
  }, [swapTokenInfo.tokenABalance]);

  const isShowInfoSection = useMemo(() => {
    return (!!Number(dataTokenInfo.tokenAAmount) && !!Number(dataTokenInfo.tokenBAmount)) || isLoading;
  }, [dataTokenInfo, isLoading]);

  const isLoadingTokenA = useMemo((): boolean => {
    return (isLoading && direction !== "EXACT_IN") || (isRefetching && direction === "EXACT_OUT");
  }, [isLoading, direction, isRefetching]);

  const isLoadingTokenB = useMemo((): boolean => {
    return (isLoading || isRefetching) && direction === "EXACT_IN";
  }, [isLoading, direction, isRefetching]);

  const { priceStyle: tokenAPriceStyle, shouldShowPriceWarning: tokenAShouldShowPriceWarning } = useTokenPriceInfo({
    priceGradeType: swapTokenInfo.tokenAPriceGrade,
  });

  const { priceStyle: tokenBPriceStyle, shouldShowPriceWarning: tokenBShouldShowPriceWarning } = useTokenPriceInfo({
    priceGradeType: swapTokenInfo.tokenBPriceGrade,
  });

  return (
    <div css={wrapper}>
      <div className="header">
        <span className="title">{t("common:action.swap")}</span>
        <div className="header-button">
          <button className="setting-button link-button" onClick={handleCopied}>
            <IconLink className="setting-icon" />
            {copied && (
              <CopyTooltip>
                <div className={`box ${themeKey}-shadow`}>
                  <span>{t("common:swapUrlCopied")}</span>
                </div>
                <IconPolygon className="polygon-icon" />
              </CopyTooltip>
            )}
          </button>
          <button className="setting-button" onClick={handleSetting}>
            <IconSettings className="setting-icon" />
          </button>
        </div>
      </div>
      <div className="inputs">
        <div className={cx("from", { "is-focused": focusedField === "A" })}>
          <div className="amount">
            <input
              className={cx("amount-text", {
                "text-opacity": isLoadingTokenA,
                "amount-pending": !!pendingBalance,
              })}
              aria-busy={isLoadingTokenA || !!pendingBalance}
              // While the reserve is being measured the whole balance stands in
              // as a placeholder: the answer is that, less what it costs to send.
              value={pendingBalance ? "" : dataTokenInfo.tokenAAmount}
              onChange={onChangeTokenAAmount}
              onFocus={() => setFocusedField("A")}
              onBlur={() => setFocusedField(null)}
              placeholder={pendingBalance ?? "0"}
              autoComplete={"off"}
              spellCheck={"false"}
              inputMode={"decimal"}
            />
            <div className="token">
              <SelectPairButton
                token={tokenA}
                changeToken={changeTokenA}
                additionalTokens={additionalTokenATokens}
                tradableOnly
              />
            </div>
          </div>
          <div className="info">
            <span
              className={cx("price-text", tokenAPriceStyle.className, { "text-opacity": isLoadingTokenA })}
              aria-busy={isLoadingTokenA}
            >
              {dataTokenInfo.tokenAUSDStr}
              {tokenAShouldShowPriceWarning && dataTokenInfo.tokenAAmount && <PriceWarning type="PRICE" />}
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
        </div>
        <div className={cx("to", { "is-focused": focusedField === "B" })}>
          <div className="amount">
            <input
              className={cx("amount-text", { "text-opacity": isLoadingTokenB, "amount-pending": !!pendingBalance })}
              aria-busy={isLoadingTokenB || !!pendingBalance}
              value={pendingBalance ? "" : dataTokenInfo.tokenBAmount}
              onChange={onChangeTokenBAmount}
              onFocus={() => setFocusedField("B")}
              onBlur={() => setFocusedField(null)}
              placeholder={pendingBalance ? dataTokenInfo.tokenBAmount || "0" : "0"}
              autoComplete={"off"}
              spellCheck={"false"}
              inputMode={"decimal"}
            />
            <div className="token">
              <SelectPairButton
                token={tokenB}
                changeToken={changeTokenB}
                additionalTokens={additionalTokenBTokens}
                tradableOnly
              />
            </div>
          </div>
          <div className="info">
            <span
              className={cx("price-text", tokenBPriceStyle.className, { "text-opacity": isLoadingTokenB })}
              aria-busy={isLoadingTokenB}
            >
              {dataTokenInfo.tokenBUSDStr}
              {tokenBShouldShowPriceWarning && dataTokenInfo.tokenBAmount && <PriceWarning type="PRICE" />}
            </span>
            <div className="balance-wrapper">
              {connectedWallet && <IconWallet />}
              <span className={`balance-text ${tokenB && connectedWallet && "balance-text-disabled"}`}>
                {balanceBDisplay}
              </span>
            </div>
          </div>
        </div>
        <div className="arrow" onClick={switchSwapDirection}>
          <div className="shape">
            <IconSwapArrowDown className="shape-icon" />
          </div>
        </div>
      </div>
      {!isSameToken && swapSummaryInfo && isShowInfoSection && (
        <SwapCardContentDetail
          swapSummaryInfo={swapSummaryInfo}
          swapRouteInfos={swapRouteInfos}
          isLoading={isLoading}
          setSwapRateAction={setSwapRateAction}
          priceImpactStatus={priceImpactStatus}
          swapTokenInfo={swapTokenInfo}
        />
      )}
      <div className="footer">
        <SwapButton
          isSwitchNetwork={isSwitchNetwork}
          connectedWallet={connectedWallet}
          isAvailSwap={isAvailSwap}
          openConfirmModal={swapNow}
          openConnectWallet={connectWallet}
          text={swapButtonText}
          isLoading={isLoading || isRefetching}
          switchNetwork={switchNetwork}
        />
      </div>
    </div>
  );
};

interface SwapButtonProps {
  connectedWallet: boolean;
  isAvailSwap: boolean;
  text: string;
  isSwitchNetwork: boolean;
  isLoading: boolean;

  openConfirmModal: () => void;
  openConnectWallet: () => void;
  switchNetwork: () => void;
}

const SwapButton: React.FC<SwapButtonProps> = ({
  connectedWallet,
  isAvailSwap,
  text,
  openConfirmModal,
  openConnectWallet,
  isSwitchNetwork,
  switchNetwork,
  isLoading,
}) => {
  const defaultStyle = {
    fullWidth: true,
    hierarchy: ButtonHierarchy.Primary,
  };

  if (!connectedWallet) {
    return (
      <Button
        text={text}
        style={defaultStyle}
        onClick={openConnectWallet}
        className={`confirm-button button-swap ${isLoading ? "loading" : ""}`}
        disabled={isLoading}
      />
    );
  }

  if (isSwitchNetwork) {
    return (
      <Button
        text={text}
        style={defaultStyle}
        onClick={switchNetwork}
        className={`confirm-button button-swap ${isLoading ? "loading" : ""}`}
        disabled={isLoading}
      />
    );
  }

  if (!isAvailSwap) {
    return (
      <Button
        text={text}
        disabled={isLoading}
        className={"confirm-button"}
        style={{
          ...defaultStyle,
          hierarchy: ButtonHierarchy.Gray,
        }}
      />
    );
  }

  return (
    <Button
      text={text}
      style={defaultStyle}
      onClick={openConfirmModal}
      className={`confirm-button button-swap ${isLoading ? "loading" : ""}`}
      disabled={isLoading}
    />
  );
};

export default TokenSwap;
