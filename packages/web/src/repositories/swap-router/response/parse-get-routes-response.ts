import BigNumber from "bignumber.js";

import { EstimatedRoute } from "@models/swap/swap-route-info";
import { GetRoutesResponse } from "./get-routes-response";

export interface RouteApiResponse extends Omit<GetRoutesResponse, "amount" | "feeAmount" | "estimatedRoutes"> {
  amount: unknown;
  feeAmount?: unknown;
  estimatedRoutes: (Omit<EstimatedRoute, "amountIn" | "amountOut"> & {
    amountIn: unknown;
    amountOut: unknown;
  })[];
}

interface JsonScope {
  path: string[];
  array: boolean;
  key?: string;
}

/** Preserve the numeric lexemes of route quantities before JSON.parse can round them. */
export function parseGetRoutesResponse(text: string): RouteApiResponse {
  const scopes: JsonScope[] = [];
  let copied = 0;
  let rewritten = "";

  for (let index = 0; index < text.length; ) {
    const char = text[index];
    const scope = scopes[scopes.length - 1];

    if (char === "\"") {
      const start = index++;
      while (index < text.length && text[index] !== "\"") {
        index += text[index] === "\\" ? 2 : 1;
      }
      index++;
      let next = index;
      while (/\s/.test(text[next] ?? "")) next++;
      if (scope && !scope.array && text[next] === ":") {
        scope.key = JSON.parse(text.slice(start, index));
      }
      continue;
    }

    if (char === "{" || char === "[") {
      const path = scope ? [...scope.path, scope.array ? "[]" : scope.key ?? ""] : [];
      scopes.push({ path, array: char === "[" });
      index++;
      continue;
    }
    if (char === "}" || char === "]") {
      scopes.pop();
      index++;
      continue;
    }

    if (char === "-" || (char >= "0" && char <= "9")) {
      const token = text.slice(index).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/)?.[0];
      if (token) {
        const isTotal = scope && !scope.array && scope.path.length === 0 &&
          (scope.key === "amount" || scope.key === "feeAmount");
        const isRouteAmount =
          scope &&
          !scope.array &&
          scope.path.length === 2 &&
          scope.path[0] === "estimatedRoutes" &&
          scope.path[1] === "[]" &&
          (scope.key === "amountIn" || scope.key === "amountOut");
        if (isTotal || isRouteAmount) {
          rewritten += text.slice(copied, index) + JSON.stringify(token);
          copied = index + token.length;
        }
        index += token.length;
        continue;
      }
    }
    index++;
  }

  return JSON.parse(rewritten + text.slice(copied)) as RouteApiResponse;
}

function routeQuantityOrNull(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  }
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) {
    return null;
  }
  const amount = BigNumber(value);
  return amount.isFinite() && amount.isInteger() ? amount.toFixed(0) : null;
}

function routeQuantity(value: unknown): string {
  const amount = routeQuantityOrNull(value);
  if (amount === null) throw new Error("Invalid route quantity");
  return amount;
}

/** Normalize only atomic quantities; quote percentages and pool prices stay numeric. */
export function normalizeGetRoutesResponse(response: RouteApiResponse): GetRoutesResponse {
  return {
    amount: routeQuantity(response.amount),
    feeAmount: response.feeAmount == null ? response.feeAmount : routeQuantityOrNull(response.feeAmount),
    estimatedRoutes: response.estimatedRoutes.map(route => ({
      ...route,
      amountIn: routeQuantity(route.amountIn),
      amountOut: routeQuantity(route.amountOut),
    })),
    status: response.status,
  };
}
