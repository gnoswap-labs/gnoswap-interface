import { XGNS_TOKEN_PATH } from "@constants/environment.constant";
import { isTokenTradable, TokenModel } from "@models/token/token-model";

const XGNS_SYMBOL_SUFFIX = ".xGNS";
const KNOWN_XGNS_REALM_PATH = "gno.land/r/gnoswap/gov/xgns";

/**
 * xGNS is listed under its realm path (the configured one) or its canonical token path (`<realm>.xGNS`).
 * Only these paths identify it: a symbol or a name is not enough, as any token can carry them.
 */
const configuredXgnsRealm = XGNS_TOKEN_PATH?.endsWith(XGNS_SYMBOL_SUFFIX)
  ? XGNS_TOKEN_PATH.slice(0, -XGNS_SYMBOL_SUFFIX.length)
  : XGNS_TOKEN_PATH;
const xgnsTokenPaths = new Set([KNOWN_XGNS_REALM_PATH, `${KNOWN_XGNS_REALM_PATH}${XGNS_SYMBOL_SUFFIX}`]);
if (configuredXgnsRealm) {
  xgnsTokenPaths.add(configuredXgnsRealm);
  xgnsTokenPaths.add(`${configuredXgnsRealm}${XGNS_SYMBOL_SUFFIX}`);
}

export const isXgnsToken = (token: Pick<TokenModel, "path"> | null | undefined): boolean =>
  !!token?.path && xgnsTokenPaths.has(token.path);

/** xGNS is a receipt of delegation and cannot be sent to another address. Other tokens keep their own rules. */
export const canSendToken = (token: Pick<TokenModel, "path"> | null | undefined): boolean => !isXgnsToken(token);

/**
 * Pools take tokens the API does not mark as non-tradable, except xGNS.
 * Metadata that does not report tradability keeps working, as everywhere else.
 */
export const canPoolToken = (token: Pick<TokenModel, "path" | "tradable"> | null | undefined): boolean =>
  !!token && isTokenTradable(token) && !isXgnsToken(token);
