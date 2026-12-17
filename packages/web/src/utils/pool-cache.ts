import { QueryClient } from "@tanstack/react-query";

import { EventStatus } from "@common/modules/event-store/types";
import { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { encryptId } from "@utils/common";

type PoolCachePhase = "rpc" | "indexed" | "all";

/** Invalidate only queries for the affected pool paths, including overlapping RPC batches. */
export function invalidatePoolQueries(
  queryClient: QueryClient,
  poolPaths: readonly string[],
  { chainId, phase = "all", priceChanged = true }: {
    chainId: string | null | undefined;
    phase?: PoolCachePhase;
    priceChanged?: boolean;
  },
) {
  const paths = new Set(poolPaths.filter(Boolean).map(encryptId));
  if (paths.size === 0) return Promise.resolve();

  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [key, scopeOrPath, detailPath] }) => {
      if (key === QUERY_KEY.poolDetail) {
        return phase !== "rpc" && scopeOrPath === chainId &&
          typeof detailPath === "string" && paths.has(encryptId(detailPath));
      }
      const path = scopeOrPath;
      if (key === QUERY_KEY.rpcPools) {
        return phase !== "indexed" && Array.isArray(path) && path.some(poolPath => paths.has(encryptId(poolPath)));
      }
      if (typeof path !== "string" || !paths.has(encryptId(path))) return false;
      switch (key) {
        case QUERY_KEY.poolSqrtPriceX96:
          return phase !== "indexed" && priceChanged;
        case QUERY_KEY.poolLiquidity:
        case QUERY_KEY.poolTicks:
          return phase !== "indexed";
        case QUERY_KEY.poolLiquidityTicks:
        case QUERY_KEY.poolFromDb:
          return phase !== "rpc";
        case QUERY_KEY.prices:
          return phase !== "rpc" && priceChanged;
        default:
          return false;
      }
    },
  });
}

/** Callbacks run after RPC confirmation and after the server indexes that block, respectively. */
export function createPoolMutationRefresh(
  queryClient: QueryClient,
  {
    poolPaths,
    chainId,
    address,
    priceChanged = false,
    updateBalances,
  }: {
    poolPaths: readonly string[];
    chainId: string | null | undefined;
    address: string | null | undefined;
    priceChanged?: boolean;
    updateBalances: () => Promise<void>;
  },
) {
  const paths = [...poolPaths];
  return {
    onUpdate: async (status: EventStatus) => {
      if (status !== "SUCCESS") return;
      await Promise.all([
        invalidatePoolQueries(queryClient, paths, { chainId, phase: "rpc", priceChanged }),
        updateBalances(),
      ]);
    },
    onEmit: async (status: EventStatus) => {
      if (status !== "SUCCESS") return;
      await Promise.all([
        invalidatePoolQueries(queryClient, paths, { chainId, phase: "indexed", priceChanged }),
        queryClient.invalidateQueries([QUERY_KEY.pools]),
        queryClient.invalidateQueries({
          predicate: query => query.queryKey[0] === QUERY_KEY.positionDetail &&
            paths.includes((query.state.data as PositionModel | undefined)?.poolPath ?? ""),
        }),
        ...(chainId && address
          ? [
              queryClient.invalidateQueries([QUERY_KEY.positions, chainId, address]),
              queryClient.invalidateQueries([QUERY_KEY.positionSummary, chainId, address]),
              queryClient.invalidateQueries([QUERY_KEY.positionRewards, chainId, address]),
              queryClient.invalidateQueries([QUERY_KEY.portfolioRewards, chainId, address, "SWAP_FEES"]),
              queryClient.invalidateQueries([QUERY_KEY.portfolioRewards, chainId, address, "POSITION_STAKING_REWARDS"]),
            ]
          : []),
      ]);
    },
  };
}
