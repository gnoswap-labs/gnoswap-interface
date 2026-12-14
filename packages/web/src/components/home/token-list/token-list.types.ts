import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { type TokenInfo } from "@models/token/token-info";
import { type TokenPairInfo } from "@models/token/token-pair-info";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { ValuesType } from "utility-types";

export interface NegativeStatusType {
  status: MATH_NEGATIVE_TYPE;
  value: string;
}

export interface MostLiquidPool {
  tokenPair: TokenPairInfo;
  feeRate: string;
}

export interface Token {
  token: TokenInfo;
  price: string;
  priceOf1d: NegativeStatusType;
  priceOf7d: NegativeStatusType;
  priceOf30d: NegativeStatusType;
  marketCap: string;
  liquidity: string;
  volume24h: string;
  mostLiquidPool?: MostLiquidPool;
  last7days: number[];
  idx: number;
  graphStatus: MATH_NEGATIVE_TYPE;
  isNative: boolean;
  priceGradeType: TOKEN_PRICE_GRADE_TYPE;
}

export const TABLE_HEAD = {
  INDEX: "#",
  NAME: "Main:tokenList.header.nameCol",
  PRICE: "Main:tokenList.header.priceCol",
  PRICE_OF_1D: "1d",
  PRICE_OF_7D: "7d",
  PRICE_OF_30D: "30d",
  MARKET_CAP: "Main:tokenList.header.marketCapCol",
  LIQUIDITY: "TVL",
  VOLUME: "Main:tokenList.header.volumeCol",
  MOST_LIQUID_POOL: "Main:tokenList.header.mostLiquidCol",
  LAST_7_DAYS: "Main:tokenList.header.last7daysCol",
} as const;

export const TABLE_HEAD_MOBILE = {
  NAME: "Main:tokenList.header.nameCol",
  PRICE: "Main:tokenList.header.priceCol",
} as const;

export type TABLE_HEAD = ValuesType<typeof TABLE_HEAD>;

export type SortableTableHead = Exclude<TABLE_HEAD, typeof TABLE_HEAD.MOST_LIQUID_POOL | typeof TABLE_HEAD.LAST_7_DAYS>;

export const isSortableHead = (head: TABLE_HEAD): head is SortableTableHead =>
  head !== TABLE_HEAD.MOST_LIQUID_POOL && head !== TABLE_HEAD.LAST_7_DAYS;

export interface SortOption {
  key: SortableTableHead;
  direction: "asc" | "desc";
}

export const TOKEN_TYPE = {
  ALL: "All",
  GRC20: "GRC20",
} as const;

export type TOKEN_TYPE = ValuesType<typeof TOKEN_TYPE>;
