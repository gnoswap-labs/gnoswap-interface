import { PoolDetailModel } from "@models/pool/pool-detail-model";
import { PoolModel } from "@models/pool/pool-model";
import { AddLiquidityMessagesRequest, AddLiquidityRequest } from "./request/add-liquidity-request";
import { CreatePoolRequest } from "./request/create-pool-request";
import { CreateExternalIncentiveRequest } from "./request/create-external-incentive-request";
import { CollectExternalIncentivePenaltyRequest } from "./request/collect-external-incentive-penalty-request";
import { RemoveExternalIncentiveRequest } from "./request/remove-external-incentive-request";
import { AddLiquidityFailedResponse, AddLiquiditySuccessResponse } from "./response/add-liquidity-response";
import { CreatePoolFailedResponse, CreatePoolSuccessResponse } from "./response/create-pool-response";
import { SendTransactionResponse, TransactionMessage, WalletResponse } from "@common/clients/wallet-client/protocols";
import { PoolStakingModel } from "@models/pool/pool-staking";
import { PoolStakingSummaryModel } from "@models/pool/pool-staking-summary";
import { PoolPricesResponse } from "./response";
import { CHART_DAY_SCOPE_TYPE } from "@constants/option.constant";
import { PoolLiquidityTickModel } from "@models/pool/pool-liquidity-model";

export interface PoolPageParams {
  page: number;
  limit: number;
  search?: string;
  incentivized?: boolean;
  sortBy?: "name" | "pairName" | "tvl" | "volume24h" | "fees24h" | "apr" | "stakingApr";
  sortDir?: "asc" | "desc";
  tokenPath?: string;
  tokenPathB?: string;
  minTvl?: number;
  address?: string;
}

export interface PoolPage {
  items: PoolModel[];
  totalCount: number;
}

export interface PoolDetailRequestOptions {
  signal?: AbortSignal;
  timeout?: number;
}

export interface PoolRepository {
  getPoolPage: (params: PoolPageParams) => Promise<PoolPage>;

  getCreationFee: () => Promise<number>;

  getIncentiveCreationDeposit: () => Promise<string>;

  getAllowedExternalRewardTokenPaths: () => Promise<string[]>;

  getWithdrawalFee: () => Promise<number>;

  getUnstakingFee: () => Promise<number>;

  getLatestBlockHeight: () => Promise<string>;

  getPoolDetailByPoolPath: (poolPath: string, options?: PoolDetailRequestOptions) => Promise<PoolDetailModel>;

  getLiquidityTicksOfPoolByPath: (poolPath: string) => Promise<PoolLiquidityTickModel[]>;

  getPoolPriceByPoolPath: (poolPath: string, period?: CHART_DAY_SCOPE_TYPE) => Promise<PoolPricesResponse>;

  createPool: (
    request: CreatePoolRequest,
  ) => Promise<WalletResponse<CreatePoolSuccessResponse | CreatePoolFailedResponse>>;

  /** The messages `addLiquidity` would broadcast, approvals included. */
  makeAddLiquidityMessages: (request: AddLiquidityMessagesRequest) => Promise<TransactionMessage[]>;

  addLiquidity: (
    request: AddLiquidityRequest,
  ) => Promise<WalletResponse<AddLiquiditySuccessResponse | AddLiquidityFailedResponse>>;

  createExternalIncentive: (
    request: CreateExternalIncentiveRequest,
  ) => Promise<WalletResponse<SendTransactionResponse<string[] | null>> | null>;

  removeExternalIncentive: (
    request: RemoveExternalIncentiveRequest,
  ) => Promise<WalletResponse<SendTransactionResponse<string[] | null>>>;

  collectExternalIncentivePenalty: (
    request: CollectExternalIncentivePenaltyRequest,
  ) => Promise<WalletResponse<SendTransactionResponse<string[] | null>>>;

  getPoolStakingList: (poolPath: string) => Promise<PoolStakingModel[]>;

  getPoolStakingListByAddress: (address: string) => Promise<PoolStakingModel[]>;

  getPoolStakingSummary: (poolPath: string) => Promise<PoolStakingSummaryModel | null>;

  getPoolLiquidity: (poolPath: string) => Promise<string>;

  getPoolTicks: (poolPath: string, tickLower?: number, tickUpper?: number) => Promise<number[]>;

  getPoolTickSpacing: (poolPath: string) => Promise<number>;

  getPoolSqrtPriceX96: (poolPath: string) => Promise<bigint>;
}
