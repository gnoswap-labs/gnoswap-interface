import type { TokenModel } from "@models/token/token-model";

interface PooledTokenInfo {
  token: TokenModel;
  amount: string;
}

export function toPoolPairMessageData(
  pooledTokenInfos: readonly PooledTokenInfo[] | undefined,
  transformToken: (token: TokenModel) => TokenModel = token => token,
) {
  const tokenA = pooledTokenInfos?.[0];
  const tokenB = pooledTokenInfos?.[1];
  if (!tokenA?.token || !tokenB?.token) {
    throw new Error("Missing pooled token information");
  }

  return {
    tokenASymbol: transformToken(tokenA.token).symbol,
    tokenBSymbol: transformToken(tokenB.token).symbol,
    tokenAAmount: tokenA.amount,
    tokenBAmount: tokenB.amount,
  };
}
