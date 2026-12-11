import { GNOT_UNIT_DENOM } from "@common/values/token-constant";
import {
  type MostLiquidPool,
  type NegativeStatusType,
  type SortableTableHead,
  type SortOption,
  TABLE_HEAD,
  type Token,
  TOKEN_TYPE,
} from "@components/home/token-list/token-list.types";
import { SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { type TokenInfo } from "@models/token/token-info";
import { isNativeToken, TokenModel } from "@models/token/token-model";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { TokenPriceModel } from "@models/token/token-price-model";
import { checkPositivePrice } from "@utils/common";
import { formatOtherPrice, formatPrice } from "@utils/new-number-utils";
import { getLast7dGraphStatus } from "./token-list-graph-status";

interface RankedToken {
  token: TokenModel;
  price?: Partial<TokenPriceModel>;
  idx: number;
}

export interface GetTokenListPageParams {
  tokens: TokenModel[];
  tokenPrices: Record<string, TokenPriceModel | undefined>;
  tokenType: TOKEN_TYPE;
  keyword: string;
  sortOption: SortOption;
  page: number;
  pageSize: number;
  wugnotPath: string;
  getGnotPath: (token: TokenModel | undefined) => TokenInfo;
}

const isFiniteNumericString = (value?: string): value is string =>
  Boolean(value?.trim()) && Number.isFinite(Number(value));

const toSortableNumber = (value?: string) => (isFiniteNumericString(value) ? Number(value) : -Infinity);

const pctChange = (latest?: string, previous?: string) => {
  if (!isFiniteNumericString(latest) || !isFiniteNumericString(previous)) return -Infinity;
  const current = Number(latest);
  const base = Number(previous);
  return base === 0 ? 0 : ((current - base) / base) * 100;
};

const compareValues = (a: number | string, b: number | string) => {
  // Strings compare in reverse on purpose: the NAME header enters in "desc" (A-Z) and toggles to "asc" (Z-A).
  if (typeof a === "string" && typeof b === "string") return b.localeCompare(a);
  return a < b ? -1 : a > b ? 1 : 0;
};

const sortAccessors: Record<SortableTableHead, (row: RankedToken) => number | string> = {
  [TABLE_HEAD.INDEX]: row => row.idx,
  [TABLE_HEAD.NAME]: row => row.token.name,
  [TABLE_HEAD.PRICE]: row => toSortableNumber(row.price?.usd),
  [TABLE_HEAD.VOLUME]: row => toSortableNumber(row.price?.volumeUsd24h),
  [TABLE_HEAD.MARKET_CAP]: row => toSortableNumber(row.price?.marketCap),
  [TABLE_HEAD.LIQUIDITY]: row => toSortableNumber(row.price?.lockedTokensUsd),
  [TABLE_HEAD.PRICE_OF_1D]: row => pctChange(row.price?.pricesBefore?.latestPrice, row.price?.pricesBefore?.price1d),
  [TABLE_HEAD.PRICE_OF_7D]: row => pctChange(row.price?.pricesBefore?.latestPrice, row.price?.pricesBefore?.price7d),
  [TABLE_HEAD.PRICE_OF_30D]: row => pctChange(row.price?.pricesBefore?.latestPrice, row.price?.pricesBefore?.price30d),
};

const formatChange = (latest?: string, previous?: string): NegativeStatusType => {
  const safeLatest = isFiniteNumericString(latest) ? latest : "";
  const safePrevious = isFiniteNumericString(previous) ? previous : "";
  const { status, percentDisplay } = checkPositivePrice(safeLatest, safePrevious, { displayStatusSign: false });
  return { status, value: percentDisplay };
};

// A pool that can't be linked (unknown fee tier or a pair token missing from the list) is not shown.
const formatPool = (
  pool: string | undefined,
  toPairToken: (path: string) => TokenInfo | undefined,
): MostLiquidPool | undefined => {
  const [pathA, pathB, fee] = pool?.split(":") ?? [];
  const feeRate = SwapFeeTierInfoMap[`FEE_${fee}` as SwapFeeTierType]?.rateStr;
  const tokenA = pathA ? toPairToken(pathA) : undefined;
  const tokenB = pathB ? toPairToken(pathB) : undefined;
  if (!feeRate || !tokenA || !tokenB) return undefined;
  return { tokenPair: { tokenA, tokenB }, feeRate };
};

const buildLast7Days = (price?: Partial<TokenPriceModel>): number[] => {
  const historyPoints = [...(price?.last7d ?? [])]
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
    .map(point => (point.price ? Number(point.price) : 0))
    .filter(Number.isFinite);
  const latest = price?.pricesBefore?.latestPrice;
  return isFiniteNumericString(latest) ? [...historyPoints, Number(latest)] : historyPoints;
};

const formatRow = ({ token, price, idx }: RankedToken, toPairToken: (path: string) => TokenInfo | undefined): Token => {
  const before = price?.pricesBefore;
  const last7days = buildLast7Days(price);

  return {
    idx,
    token: {
      path: token.path,
      name: token.name,
      symbol: token.symbol,
      displaySymbol: token.displaySymbol,
      logoURI: token.logoURI,
    },
    price: isFiniteNumericString(price?.usd) ? formatPrice(price.usd, { isKMB: false, forcedDecimals: true }) : "--",
    priceOf1d: formatChange(before?.latestPrice, before?.price1d),
    priceOf7d: formatChange(before?.latestPrice, before?.price7d),
    priceOf30d: formatChange(before?.latestPrice, before?.price30d),
    marketCap: isFiniteNumericString(price?.marketCap)
      ? `$${Math.floor(Number(price.marketCap)).toLocaleString()}`
      : "-",
    liquidity: formatOtherPrice(price?.lockedTokensUsd, { decimals: 0, isKMB: false }),
    volume24h: formatOtherPrice(price?.volumeUsd24h, { decimals: 0, isKMB: false }),
    mostLiquidPool: formatPool(price?.mostLiquidityPool, toPairToken),
    last7days,
    graphStatus: getLast7dGraphStatus(last7days),
    isNative: isNativeToken(token),
    priceGradeType: price?.priceGradeType ?? TOKEN_PRICE_GRADE_TYPE.NONE,
  };
};

export const getTokenListPage = ({
  tokens,
  tokenPrices,
  tokenType,
  keyword,
  sortOption,
  page,
  pageSize,
  wugnotPath,
  getGnotPath,
}: GetTokenListPageParams): { pageTokens: Token[]; totalPage: number } => {
  const pathFilter = tokenType === TOKEN_TYPE.GRC20 ? "gno.land/r/" : "";
  const ranked: RankedToken[] = tokens
    .filter(token => token.path !== wugnotPath && token.path.includes(pathFilter))
    .map(token => {
      const isGnot = token.path === GNOT_UNIT_DENOM;
      const rawPrice = tokenPrices[isGnot ? wugnotPath : token.path];
      const price = isGnot ? { ...rawPrice, marketCap: tokenPrices.ugnot?.marketCap } : rawPrice;
      return { token, price };
    })
    .sort(
      (a, b) =>
        compareValues(toSortableNumber(b.price?.volumeUsd24h), toSortableNumber(a.price?.volumeUsd24h)) ||
        compareValues(toSortableNumber(b.price?.marketCap), toSortableNumber(a.price?.marketCap)) ||
        compareValues(toSortableNumber(b.price?.lockedTokensUsd), toSortableNumber(a.price?.lockedTokensUsd)) ||
        a.token.name.localeCompare(b.token.name),
    )
    .map((entry, idx) => ({ ...entry, idx }));

  const query = keyword.toLowerCase();
  const valueOf = sortAccessors[sortOption.key];
  const direction = sortOption.direction === "asc" ? 1 : -1;
  const matched = ranked
    .filter(({ token }) => token.name.toLowerCase().includes(query) || token.symbol.toLowerCase().includes(query))
    .sort((a, b) => direction * compareValues(valueOf(a), valueOf(b)));

  const toPairToken = (path: string): TokenInfo | undefined => {
    const pairToken = tokens.find(t => t.path === path);
    if (!pairToken) return undefined;
    const { name, symbol, displaySymbol, logoURI } = getGnotPath(pairToken);
    return { path: pairToken.path, name, symbol, displaySymbol, logoURI };
  };

  const start = (page - 1) * pageSize;
  return {
    pageTokens: matched.slice(start, start + pageSize).map(entry => formatRow(entry, toPairToken)),
    totalPage: Math.ceil(matched.length / pageSize),
  };
};
