import { TokenPairInfo } from "./token-pair-info";

export interface MostLiquidPool {
  poolId: string;
  tokenPair: TokenPairInfo;
  feeRate: string;
}
export type Grc20RoutePlaceholder = "$to" | "$from" | "$spender" | "$owner" | "$amount";

export interface Grc20Route {
  name: string;
  args: string[];
}

export interface Grc20Routes {
  funcs: Record<string, Grc20Route>;
}

export interface TokenModel {
  path: string;

  type: "Native" | "GRC20";

  address?: string;

  chainId: string;

  name: string;

  symbol: string;

  displaySymbol: string;

  decimals: number;

  logoURI: string;

  createdAt: string;

  isWrappedGasToken?: boolean;

  isGasToken?: boolean;

  description?: string;

  websiteURL?: string;

  twitterURL?: string;

  discordURL?: string;

  docsURL?: string;

  wrappedPath?: string;

  denom?: string;

  isVerified?: boolean;

  /** Whether the token can be traded. The API omits it until it reports tradability, which means tradable. */
  tradable?: boolean;

  priceID: string;

  pkgPath?: string;

  routes?: Grc20Routes;
}

export interface NativeTokenModel extends TokenModel {
  wrappedPath: string;
}

export function isNativeToken(token: TokenModel): token is NativeTokenModel {
  return token.type?.toLowerCase() === "native";
}

export function isNativeTokenByType(type: "Native" | string) {
  return type.toLowerCase() === "native";
}

/** A token is tradable unless the API says otherwise, so metadata without the field keeps working. */
export function isTokenTradable(token: Pick<TokenModel, "tradable">) {
  return token.tradable !== false;
}
