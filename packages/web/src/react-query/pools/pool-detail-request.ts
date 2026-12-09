import { PoolDetailRequestOptions } from "@repositories/pool";

const POOL_DETAIL_TIMEOUT = 15_000;

export const poolDetailRequestOptions = (signal?: AbortSignal): PoolDetailRequestOptions => ({
  signal,
  timeout: POOL_DETAIL_TIMEOUT,
});
