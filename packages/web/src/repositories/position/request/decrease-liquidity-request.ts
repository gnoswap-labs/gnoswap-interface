import { TokenModel } from "@models/token/token-model";

export interface DecreaseLiquidityRequest {
  lpTokenId: string;

  calculatedLiquidity: string;

  tokenA: TokenModel;

  tokenB: TokenModel;

  /** Expected tokenA amount in raw units, before slippage. */
  tokenAAmountRaw: string;

  /** Expected tokenB amount in raw units, before slippage. */
  tokenBAmountRaw: string;

  slippage: number;

  deadline?: string;

  caller: string;

  gasFee?: string;

  gasUsed?: string;
}
