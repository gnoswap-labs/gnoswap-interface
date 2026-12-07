import axios from "axios";
import { useMemo } from "react";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { PositionMapper } from "@models/position/mapper/position-mapper";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetPoolDetailByPath } from "@query/pools/use-get-pool-detail-by-path";
import { useGetPositionById } from "@query/positions/use-get-position-by-id";
import { isGNOTPath } from "@utils/common";

export type ManagedPositionStatus = "loading" | "ready" | "not-found" | "not-owner" | "wrong-pool" | "error";

export const useManagedPosition = (
  positionId: string | null,
  poolPath: string | null,
  address: string | undefined,
  isRouteReady: boolean,
) => {
  const validId = !!positionId && /^\d+$/.test(positionId);
  const enabled = isRouteReady && validId && !!poolPath && !!address;
  const positionQuery = useGetPositionById(positionId || "", { enabled, retry: false });
  const poolQuery = useGetPoolDetailByPath(poolPath, { enabled, retry: false }, false);
  const position = positionQuery.data;
  const pool = poolQuery.data;

  let status: ManagedPositionStatus;
  if (!isRouteReady || !address) {
    status = "loading";
  } else if (!validId || !poolPath) {
    status = "not-found";
  } else if (positionQuery.isError) {
    status = axios.isAxiosError(positionQuery.error) && positionQuery.error.response?.status === 404
      ? "not-found"
      : "error";
  } else if (positionQuery.isFetching || !position) {
    status = "loading";
  } else if (position.lpTokenId !== positionId) {
    status = "not-found";
  } else if (position.owner.toLowerCase() !== address.toLowerCase()) {
    status = "not-owner";
  } else if (position.poolPath !== poolPath) {
    status = "wrong-pool";
  } else if (poolQuery.isError) {
    status = "error";
  } else if (!pool) {
    status = "loading";
  } else if (pool.poolPath !== poolPath) {
    status = "error";
  } else {
    status = "ready";
  }

  const selectedPosition = useMemo<PoolPositionModel | null>(() => {
    if (status !== "ready" || !position || !pool) return null;
    return PositionMapper.makePoolPosition(position, {
      ...pool,
      tokenA: isGNOTPath(pool.tokenA.path) ? GNOT_TOKEN : pool.tokenA,
      tokenB: isGNOTPath(pool.tokenB.path) ? GNOT_TOKEN : pool.tokenB,
    });
  }, [status, position, pool]);

  const refetch = async () => {
    await Promise.all([positionQuery.refetch(), poolQuery.refetch()]);
  };

  return { selectedPosition, status, refetch };
};
