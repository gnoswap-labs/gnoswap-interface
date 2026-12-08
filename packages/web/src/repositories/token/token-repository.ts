import { TokenPriceModel } from "@models/token/token-price-model";
import { TokenSearchLogModel } from "@models/token/token-search-log-model";
import { GetTokensRequestParameters } from "./request";
import {
  IChainResponse,
  ITokenDetailResponse,
  ITokenResponse,
  MarketTokenListResponse,
  TokenListResponse,
  TokenPriceListResponse,
  TokenSearchLogListResponse,
} from "./response";
import {
  IBalancesByAddressResponse,
  IGrc20BalanceReceiptResponse,
  IGrc20TransferHistoryResponse,
} from "./response/balance-by-address-response";
import { TokenExchangeRateGraphResponse } from "./response/token-exchange-rate-response";

export type MarketTokenSort =
  | "volume24h"
  | "name"
  | "price"
  | "change1d"
  | "change7d"
  | "change30d"
  | "marketCap"
  | "liquidity";

export interface MarketTokenListRequest {
  page: number;
  limit: number;
  keyword: string;
  showUnverified: boolean;
  type?: "grc20";
  sortBy: MarketTokenSort;
  order: "asc" | "desc";
}

export interface TokenRepository {
  getTokens: (showUnverified: boolean, params?: GetTokensRequestParameters) => Promise<TokenListResponse>;
  getMarketTokens: (params: MarketTokenListRequest) => Promise<MarketTokenListResponse>;

  getTokenByPath: (path: string) => Promise<ITokenResponse>;

  getTokenPrices: () => Promise<TokenPriceListResponse>;

  getTokenPricesByPath: (path: string) => Promise<TokenPriceModel>;

  getTokenDetailByPath: (path: string) => Promise<ITokenDetailResponse>;

  createSearchLog: (searchLog: TokenSearchLogModel) => Promise<boolean>;

  getSearchLogs: () => Promise<TokenSearchLogListResponse>;

  clearSearchLogs: () => Promise<boolean>;

  getChain: () => Promise<IChainResponse>;

  getExchangeRateGraph: () => Promise<TokenExchangeRateGraphResponse>;

  getGrc20BalancesByAddress: (address: string) => Promise<IBalancesByAddressResponse>;

  getGrc20BalanceReceiptByAddress: (address: string, txHash: string) => Promise<IGrc20BalanceReceiptResponse>;

  getGrc20TransferHistoryByTxHash: (txHash: string, tokenPath: string) => Promise<IGrc20TransferHistoryResponse>;
}
