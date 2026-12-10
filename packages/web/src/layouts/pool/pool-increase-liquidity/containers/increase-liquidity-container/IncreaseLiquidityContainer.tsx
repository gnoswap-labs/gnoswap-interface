import React from "react";

import { SwapFeeTierType } from "@constants/option.constant";

import IncreaseLiquidity from "../../components/increase-liquidity/IncreaseLiquidity";
import IncreaseLiquidityLoading from "../../components/increase-liquidity/IncreaseLiquidityLoading";
import { useIncreaseHandle } from "@hooks/pool/data/use-increase-handle";
import { useIncreasePositionModal } from "@hooks/pool/ui/use-increase-position-modal";
import ManagedPositionError from "@layouts/pool/common/managed-position-error/ManagedPositionError";

const IncreaseLiquidityContainer: React.FC = () => {
  const {
    selectedPosition,
    tokenA,
    tokenB,
    fee,
    minPriceStr,
    maxPriceStr,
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
    isDepositTokenA,
    isDepositTokenB,
    loading,
    positionStatus,
    refetchPosition,
    makeMaxAmountMessages,
    maxAmountDependsOn,
  } = useIncreaseHandle();

  const { openModal } = useIncreasePositionModal({
    selectedPosition,
    tokenA,
    tokenB,
    tokenAAmountInput,
    tokenBAmountInput,
    quotedPoolState: buttonType === "INCREASE_LIQUIDITY" ? quotedPoolState : null,
    slippage,
    swapFeeTier: `FEE_${fee}` as SwapFeeTierType,
    minPriceStr,
    maxPriceStr,
    rangeStatus,
    isDepositTokenA,
    isDepositTokenB,
  });

  if (positionStatus !== "loading" && positionStatus !== "ready") {
    return <ManagedPositionError status={positionStatus} retry={refetchPosition} />;
  }

  if (!tokenA || !tokenB || loading) return <IncreaseLiquidityLoading />;

  return (
    <IncreaseLiquidity
      tokenA={tokenA}
      tokenB={tokenB}
      isDepositTokenA={isDepositTokenA}
      isDepositTokenB={isDepositTokenB}
      fee={`${Number(fee) / 10000}%`}
      minPriceStr={minPriceStr}
      maxPriceStr={maxPriceStr}
      rangeStatus={rangeStatus}
      aprFee={aprFee}
      priceRangeSummary={priceRangeSummary}
      connected={connected}
      tokenAAmountInput={tokenAAmountInput}
      tokenBAmountInput={tokenBAmountInput}
      changeTokenAAmount={changeTokenAAmount}
      changeTokenBAmount={changeTokenBAmount}
      slippage={slippage}
      changeSlippage={changeSlippage}
      buttonType={buttonType}
      onSubmit={openModal}
      makeMaxAmountMessages={makeMaxAmountMessages}
      maxAmountDependsOn={maxAmountDependsOn}
    />
  );
};

export default IncreaseLiquidityContainer;
