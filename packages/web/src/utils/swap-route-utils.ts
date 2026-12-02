import { EstimatedRoute } from "@models/swap/swap-route-info";
import { TokenModel } from "@models/token/token-model";
import { checkGnotPath } from "@utils/common";

export function getSwapTokenPath(token: Pick<TokenModel, "path" | "wrappedPath">): string {
  return token.wrappedPath || checkGnotPath(token.path);
}

export function makeRoutesQuery(routes: EstimatedRoute[], fromPath: string) {
  const POOL_DIVIDER = "*POOL*";
  return routes
    .map(route => {
      let currentFromPath = fromPath;
      return route.pools
        .map(pool => {
          const { tokenA, tokenB, fee } = pool;
          const ordered = currentFromPath === tokenA;
          const inputTokenPath = ordered ? tokenA : tokenB;
          const outputTokenPath = ordered ? tokenB : tokenA;
          currentFromPath = outputTokenPath;
          return `${inputTokenPath}:${outputTokenPath}:${fee}`;
        })
        .join(POOL_DIVIDER);
    })
    .join(",");
}
