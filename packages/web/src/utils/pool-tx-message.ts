import type { TokenModel } from "@models/token/token-model";

interface PooledTokenInfo {
  token: TokenModel;
  displayAmount: string;
}

export function toPoolPairMessageData(
  pooledTokenInfos: readonly PooledTokenInfo[],
  transformToken: (token: TokenModel) => TokenModel = token => token,
) {
  const [tokenA, tokenB] = pooledTokenInfos;
  if (!tokenA?.token || !tokenB?.token) {
    return null;
  }

  return {
    tokenASymbol: transformToken(tokenA.token).symbol,
    tokenBSymbol: transformToken(tokenB.token).symbol,
    tokenAAmount: tokenA.displayAmount,
    tokenBAmount: tokenB.displayAmount,
  };
}
