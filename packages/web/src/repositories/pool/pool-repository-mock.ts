import { PoolPage, PoolPageParams, PoolPricesResponse, PoolRepository } from ".";

import { SendTransactionResponse, WalletResponse } from "@common/clients/wallet-client/protocols";
import { DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } from "@common/values";
import { PoolRPCMapper } from "@models/pool/mapper/pool-rpc-mapper";
import { PoolDetailModel } from "@models/pool/pool-detail-model";
import { PoolLiquidityTickModel } from "@models/pool/pool-liquidity-model";
import { IPoolDetailResponse, PoolModel } from "@models/pool/pool-model";
import { PoolRPCModel } from "@models/pool/pool-rpc-model";
import { PoolStakingModel } from "@models/pool/pool-staking";
import { PoolStakingSummaryModel } from "@models/pool/pool-staking-summary";
import PoolDetailDataByPath from "./mock/pool-detai-by-path.json";
import PoolDetailData from "./mock/pool-detail.json";
import rpcPools from "./mock/rpc-pools.json";
import { CHART_DAY_SCOPE_TYPE, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";

export class PoolRepositoryMock implements PoolRepository {
  constructor(private readonly pools: PoolModel[] = []) {}

  getWithdrawalFee = async (): Promise<number> => {
    return 0;
  };

  getUnstakingFee = async (): Promise<number> => {
    return 0;
  };

  getPoolPage = async (params: PoolPageParams): Promise<PoolPage> => {
    const search = params.search?.trim().toLowerCase();
    const items = this.pools.filter(pool => {
      if (
        search &&
        ![pool.poolPath, pool.tokenA.name, pool.tokenA.symbol, pool.tokenB.name, pool.tokenB.symbol].some(value =>
          value.toLowerCase().includes(search),
        )
      ) {
        return false;
      }
      if (params.incentivized !== undefined && pool.incentivized !== params.incentivized) return false;
      if (params.minTvl !== undefined && Number(pool.tvl) <= params.minTvl) return false;
      if (params.tokenPath && pool.tokenA.path !== params.tokenPath && pool.tokenB.path !== params.tokenPath)
        return false;
      if (
        params.tokenPathB &&
        !(
          (pool.tokenA.path === params.tokenPath && pool.tokenB.path === params.tokenPathB) ||
          (pool.tokenB.path === params.tokenPath && pool.tokenA.path === params.tokenPathB)
        )
      ) {
        return false;
      }
      return true;
    });
    const sortBy = params.sortBy ?? "tvl";
    const direction = params.sortDir === "asc" ? 1 : -1;
    const pairName = (pool: PoolModel) => {
      const fee = SwapFeeTierInfoMap[`FEE_${pool.fee}` as SwapFeeTierType]?.rateStr ?? "-";
      return `${pool.tokenA.symbol}/${pool.tokenB.symbol}/${fee}`;
    };
    items.sort((a, b) => {
      if (sortBy === "name") {
        return direction * a.tokenA.name.localeCompare(b.tokenA.name) || a.poolPath.localeCompare(b.poolPath);
      }
      if (sortBy === "pairName") {
        return (
          direction * pairName(a).localeCompare(pairName(b), undefined, { sensitivity: "base" }) ||
          a.poolPath.localeCompare(b.poolPath)
        );
      }
      const value = (pool: PoolModel) => {
        switch (sortBy) {
          case "volume24h":
            return Number(pool.volume24h);
          case "fees24h":
            return Number(pool.feeUsd24h);
          case "apr":
            return Number(pool.totalApr);
          case "stakingApr":
            return Number(pool.stakingApr);
          default:
            return Number(pool.tvl);
        }
      };
      return direction * (value(a) - value(b)) || a.poolPath.localeCompare(b.poolPath);
    });
    const start = (params.page - 1) * params.limit;
    return { items: items.slice(start, start + params.limit), totalCount: items.length };
  };

  getRPCPools = async (): Promise<PoolRPCModel[]> => {
    return rpcPools.map(pool => PoolRPCMapper.from(pool as never));
  };

  getPoolStakingList = async (): Promise<PoolStakingModel[]> => {
    return [];
  };

  getPoolStakingListByAddress = async (): Promise<PoolStakingModel[]> => {
    return [];
  };

  getPoolStakingSummary = async (): Promise<PoolStakingSummaryModel | null> => {
    return null;
  };

  getLatestBlockHeight = async (): Promise<string> => {
    return "";
  };

  getCreationFee = async (): Promise<string> => {
    return "0";
  };

  getIncentiveCreationDeposit = async (): Promise<string> => {
    return DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT;
  };

  getAllowedExternalRewardTokenPaths = async (): Promise<string[]> => {
    return ["gno.land/r/gnoland/wugnot", "gno.land/r/gnoswap/gns"];
  };

  getPoolDetailByPoolPath = async (): Promise<PoolDetailModel> => {
    return PoolDetailData.pool as never;
  };

  getLiquidityTicksOfPoolByPath = async (): Promise<PoolLiquidityTickModel[]> => {
    return [];
  };

  createPool = async () => {
    throw new Error("Not implements");
  };

  makeAddLiquidityMessages = async () => {
    throw new Error("Mock makeAddLiquidityMessages");
  };

  addLiquidity = async () => {
    throw new Error("Not implements");
  };

  getPoolDetailByPath = async (poolPath: string): Promise<IPoolDetailResponse> => {
    console.log(poolPath);
    return PoolDetailDataByPath as IPoolDetailResponse;
  };

  getPoolPriceByPoolPath = async (poolPath: string, period?: CHART_DAY_SCOPE_TYPE): Promise<PoolPricesResponse> => {
    console.log(poolPath, period);
    return { prices: [] };
  };

  createExternalIncentive = async (): Promise<WalletResponse<SendTransactionResponse<string[] | null>> | null> => {
    return null;
  };

  removeExternalIncentive = async (): Promise<WalletResponse<SendTransactionResponse<string[] | null>>> => ({
    code: 0,
    status: "success",
    type: "TRANSACTION_SUCCESS",
    message: "sent",
    data: { hash: "hash", height: "1", data: null },
  });

  collectExternalIncentivePenalty = this.removeExternalIncentive;

  getPoolSqrtPriceX96 = async (poolPath: string): Promise<bigint> => {
    console.log("Mock getPoolSqrtPriceX96:", poolPath);
    return 79228162514264337593543950336n;
  };

  getPoolLiquidity = async (poolPath: string): Promise<string> => {
    console.log("Mock getPoolLiquidity:", poolPath);
    return "1000000";
  };

  getPoolTicks = async (
    poolPath: string,
    tickLower: number = -887272,
    tickUpper: number = 887272,
  ): Promise<number[]> => {
    console.log("Mock getPoolTicks:", poolPath, tickLower, tickUpper);
    return [-1000, -500, 0, 500, 1000];
  };

  getPoolTickSpacing = async (poolPath: string): Promise<number> => {
    console.log("Mock getPoolTickSpacing:", poolPath);
    return 10;
  };
}
