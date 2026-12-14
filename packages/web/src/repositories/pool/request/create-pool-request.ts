import { SwapFeeTierType } from "@constants/option.constant";
import { TokenModel } from "@models/token/token-model";

export interface CreatePoolRequest {
  tokenA: TokenModel;
  tokenB: TokenModel;
  gnsToken: TokenModel;
  feeTier: SwapFeeTierType;
  tokenAAmount: string;
  tokenBAmount: string;
  startTick: number;
  minTick: number;
  maxTick: number;
  slippage: number;
  caller: string;
  createPoolFee: string; // fee is Raw Amount
  referrerAddress: string | null;
  gasFee?: string;
  gasUsed?: string;
}
