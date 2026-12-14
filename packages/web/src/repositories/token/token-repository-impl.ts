import {
  GetTokensRequestParameters,
  IChainResponse,
  ITokenDetailResponse,
  ITokenResponse,
  MarketTokenListRequest,
  MarketTokenListResponse,
  TokenListResponse,
  TokenPriceListResponse,
  TokenRepository,
  TokenSearchLogListResponse,
} from ".";

import { NetworkClient } from "@common/clients/network-client";
import { StorageClient } from "@common/clients/storage-client";
import { CommonError } from "@common/errors";
import { StorageKeyType } from "@common/values";
import { TokenPriceModel } from "@models/token/token-price-model";
import { TokenSearchLogModel } from "@models/token/token-search-log-model";
import { customSort } from "@utils/token-sort";
import { formatDisplayTokenSymbol } from "@utils/token-utils";
import mockedExchangeRateGraph from "./mock/token-exchange-rate-graph.json";
import {
  IBalancesByAddressResponse,
  IGrc20BalanceReceiptResponse,
  IGrc20BalanceReceiptWireResponse,
  IGrc20TransferHistoryResponse,
} from "./response/balance-by-address-response";
import { TokenExchangeRateGraphResponse } from "./response/token-exchange-rate-response";

const normalizeTokenDisplay = <T extends Pick<ITokenResponse, "path" | "symbol" | "displaySymbol">>(token: T): T => ({
  ...token,
  displaySymbol: formatDisplayTokenSymbol(token.symbol, token.path),
});

export class TokenRepositoryImpl implements TokenRepository {
  private networkClient: NetworkClient | null;
  private localStorageClient: StorageClient<StorageKeyType>;

  constructor(networkClient: NetworkClient | null, localStorageClient: StorageClient<StorageKeyType>) {
    this.networkClient = networkClient;
    this.localStorageClient = localStorageClient;
  }

  public getExchangeRateGraph = async (): Promise<TokenExchangeRateGraphResponse> => {
    return mockedExchangeRateGraph;
  };

  public getTokenByPath = async (path: string): Promise<ITokenResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const tempPath = path.replace(/\//g, "%2F");
    const response = await this.networkClient.get<{ data: ITokenResponse }>({
      url: `/token-metas/${tempPath}`,
    });
    return normalizeTokenDisplay(response.data.data);
  };

  public getTokens = async (
    showUnverified: boolean,
    { tradable }: GetTokensRequestParameters = {},
  ): Promise<TokenListResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    // Leave the parameter out without a filter so unfiltered requests stay unchanged.
    const tradableQuery = tradable === undefined ? "" : `&tradable=${tradable}`;
    const response = await this.networkClient.get<{ data: ITokenResponse[] }>({
      url: `/token-metas?showUnverified=${showUnverified}${tradableQuery}`,
    });
    if (response.data.data === null) {
      return { tokens: [] };
    }
    const tokens =
      response?.data?.data
        .map(normalizeTokenDisplay)
        .sort(customSort) || [];
    return { tokens };
  };

  public getMarketTokens = async (params: MarketTokenListRequest): Promise<MarketTokenListResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const query = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
      keyword: params.keyword,
      showUnverified: String(params.showUnverified),
      tradable: "true",
      sortBy: params.sortBy,
      order: params.order,
    });
    if (params.type) {
      query.set("type", params.type);
    }
    const response = await this.networkClient.get<{ data: MarketTokenListResponse }>({
      url: `/tokens?${query.toString()}`,
    });
    return {
      ...response.data.data,
      tokens: response.data.data.tokens.map(item => ({
        ...item,
        token: normalizeTokenDisplay(item.token),
        poolTokens: item.poolTokens.map(normalizeTokenDisplay),
      })),
    };
  };

  public getTokenPrices = async (): Promise<TokenPriceListResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<TokenPriceListResponse>({
      url: "/tokens/prices",
    });
    return response.data;
  };

  public getTokenPricesByPath = async (path: string): Promise<TokenPriceModel> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<{ data: TokenPriceModel }>({
      url: "/tokens/" + encodeURIComponent(path) + "/prices",
    });

    return response.data.data;
  };

  public getTokenDetailByPath = async (path: string): Promise<ITokenDetailResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const tempPath = path.replace(/\//g, "%2F");
    const response = await this.networkClient.get<{
      data: ITokenDetailResponse;
    }>({
      url: `/tokens/${tempPath}/details`,
    });
    return {
      ...response.data.data,
      bestPools: response.data.data.bestPools.map(pool => ({
        ...pool,
        tokenA: normalizeTokenDisplay(pool.tokenA),
        tokenB: normalizeTokenDisplay(pool.tokenB),
      })),
    };
  };

  public getChain = async (): Promise<IChainResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<{ data: IChainResponse }>({
      url: "/chain",
    });
    return response.data.data;
  };

  public getGrc20BalancesByAddress = async (address: string): Promise<IBalancesByAddressResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<IBalancesByAddressResponse>({
      url: `/users/${address}/balances`,
    });
    return response.data;
  };

  public getGrc20BalanceReceiptByAddress = async (
    address: string,
    txHash: string,
  ): Promise<IGrc20BalanceReceiptResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<IGrc20BalanceReceiptWireResponse>({
      url: `/users/${address}/balances/receipts?txHash=${encodeURIComponent(txHash)}`,
    });
    const body = response.data;
    return {
      message: body.message,
      data: body.data.balances,
      accountBalanceApplied: body.data.applied,
      balanceChanges: body.data.balanceChanges,
    };
  };

  public getGrc20TransferHistoryByTxHash = async (
    txHash: string,
    tokenPath: string,
  ): Promise<IGrc20TransferHistoryResponse> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }
    const response = await this.networkClient.get<IGrc20TransferHistoryResponse>({
      url: `/activity/transfers?txHash=${encodeURIComponent(txHash)}&tokenPath=${encodeURIComponent(tokenPath)}`,
    });
    return response.data;
  };

  public createSearchLog = async (searchLog: TokenSearchLogModel): Promise<boolean> => {
    const LOG_LIMIT = 10;
    const searchLogs = await this.getSearchLogs();
    const addedSearchLogs = [searchLog, ...searchLogs].slice(0, LOG_LIMIT);
    this.localStorageClient.set("search-token-logs", JSON.stringify(addedSearchLogs));
    return true;
  };

  public getSearchLogs = async (): Promise<TokenSearchLogListResponse> => {
    const logValue = this.localStorageClient.get("search-token-logs");
    if (!logValue) {
      return [];
    }

    let logs: TokenSearchLogModel[] = [];
    try {
      logs = JSON.parse(logValue);
    } catch {
      throw new Error("Invalid value");
    }
    return logs;
  };

  public clearSearchLogs = async (): Promise<boolean> => {
    this.localStorageClient.remove("search-token-logs");
    return true;
  };
}
