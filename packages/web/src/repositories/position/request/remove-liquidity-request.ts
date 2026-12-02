export interface RemoveLiquidityRequest {
  lpTokenIds: string[];

  positionLiquidities: Record<string, string>;

  tokenPaths: string[];

  caller: string;

  deadline?: string;

  gasFee?: string;

  gasUsed?: string;
}
