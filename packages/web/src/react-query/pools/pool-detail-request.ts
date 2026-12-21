import axios from "axios";

import { PoolDetailRequestOptions } from "@repositories/pool";
import { QUERY_KEY } from "@query/query-keys";

export const poolDetailQueryKey = (chainId: string | null | undefined, path: string | null) =>
  [QUERY_KEY.poolDetail, chainId, path] as const;

export const isMissingPoolDetail = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

const POOL_DETAIL_TIMEOUT = 15_000;

export const poolDetailRequestOptions = (signal?: AbortSignal): PoolDetailRequestOptions => ({
  signal,
  timeout: POOL_DETAIL_TIMEOUT,
});
