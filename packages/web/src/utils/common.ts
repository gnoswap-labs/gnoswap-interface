import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { TokenModel } from "@models/token/token-model";
import BigNumber from "bignumber.js";
import { formatPrice, formatRate } from "./new-number-utils";

export function delay<T = void>(ms: number, returnValue?: T): Promise<T> {
  return new Promise(resolve => setTimeout(() => resolve(returnValue as T), ms));
}

export function encryptId(value: string) {
  return decodeURIComponent(value);
}

export function makeRandomId() {
  return Math.random() * 19999;
}

export const parseJson = (data: string) => {
  try {
    const jsonData = JSON.parse(data);
    return jsonData;
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const checkPositivePrice = (
  currentPrice: string,
  checkPrice: string,
  {
    shortenSmallPercent = false,
    shortenSmallChange = false,
    displayStatusSign = true,
  }: {
    shortenSmallPercent?: boolean;
    shortenSmallChange?: boolean;
    displayStatusSign?: boolean;
  } = {},
) => {
  const currentAsNumber = Number(currentPrice);
  const checkAsNumber = Number(checkPrice);
  const percentValue = (() => {
    if (currentAsNumber === checkAsNumber) {
      return "0";
    }

    if (checkAsNumber > currentAsNumber) {
      if (currentAsNumber === 0) {
        return (100).toFixed();
      }
    }

    if (checkAsNumber === 0) {
      return "Infinity";
    }

    return BigNumber(currentAsNumber).dividedBy(checkAsNumber).minus(1).multipliedBy(100).abs().toFixed();
  })();

  const isEmpty = !currentPrice || !checkPrice;

  const status = (() => {
    if (isEmpty) {
      return MATH_NEGATIVE_TYPE.NONE;
    }

    if (currentAsNumber >= checkAsNumber) {
      return MATH_NEGATIVE_TYPE.POSITIVE;
    }

    return MATH_NEGATIVE_TYPE.NEGATIVE;
  })();

  const statusSign = displayStatusSign ? (status === MATH_NEGATIVE_TYPE.NEGATIVE ? "-" : "+") : "";

  const percentDisplay = (() => {
    if (status === MATH_NEGATIVE_TYPE.NONE) return "-";

    if (percentValue.includes("Infinity")) {
      return statusSign + "0.00%";
    }

    if (Number(percentValue) < 0.01) {
      if (shortenSmallPercent) {
        return statusSign + "<0.01%";
      }

      return statusSign + "0.00%";
    }

    return statusSign + formatRate(percentValue);
  })();
  const price = (() => {
    if (status === MATH_NEGATIVE_TYPE.NONE) {
      return "-";
    }

    if (Number(percentValue) < 0.01) {
      if (shortenSmallChange) {
        return statusSign + "0.00";
      }

      return (
        statusSign +
        formatPrice(BigNumber(checkAsNumber).minus(currentAsNumber).abs(), {
          isKMB: false,
        })
      );
    }

    return (
      statusSign +
      formatPrice(BigNumber(checkAsNumber).minus(currentAsNumber).abs(), {
        usd: true,
        isKMB: false,
      })
    );
  })();

  return {
    status: status,
    isEmpty: isEmpty,
    percentDisplay: percentDisplay,
    price: price,
  };
};

export const checkGnotPath = (path: string) => {
  if (path === GNOT_TOKEN.path) {
    return WRAPPED_GNOT_PATH;
  }
  return path;
};

/**
 * Removing or decreasing a GNOT pair pays out wugnot, so tx messages name the token the user receives.
 */
export const toReceivedToken = (token: TokenModel): TokenModel =>
  token.path === GNOT_TOKEN.path ? WUGNOT_TOKEN : token;

export const isGNOTPath = (path: string) => {
  return path === WRAPPED_GNOT_PATH || path === GNOT_TOKEN.path;
};

export const isWrapped = (path: string) => {
  return path === WRAPPED_GNOT_PATH;
};

export const toNativePath = (path: string) => {
  if (isWrapped(path)) {
    return GNOT_TOKEN.path;
  }
  return path;
};

export const isNativeToken = (path: string): boolean => {
  return path === GNOT_TOKEN.path;
};

export const isSameToken = (tokenAPath: string, tokenBPath: string): boolean => {
  if (!tokenAPath || !tokenBPath) return false;
  if (tokenAPath === tokenBPath) return true;
  if (isGNOTPath(tokenAPath) && isGNOTPath(tokenBPath)) return true;
  return false;
};

export function removeDuplicatesByWrappedPath(arr: TokenModel[]) {
  const seen = new Set();
  return arr.filter(obj => {
    const path = obj.path;
    if (!seen.has(path)) {
      seen.add(path);
      return true;
    }
    return false;
  });
}

/**
 * Wraps the native token path based on the provided path.
 *
 * If the input `path` matches the native token path, it returns the wrapped paths.
 * Otherwise, it returns the original `path`.
 *
 * @param {string} path - The token path to be processed.
 * @returns {string} The wrapped path if the input is native token path; otherwise, the original path.
 */
export const wrapNativeTokenPath = (path: string) => {
  if (path === GNOT_TOKEN.path) {
    return WRAPPED_GNOT_PATH;
  }
  return path;
};

const PRICE_PREFIX_SYMBOL_MAP: Record<string, string> = {
  approx: "≈",
  usd: "$",
};

/**
 * Helper to build the prefix string based on usd and approx flags.
 */
export function buildPricePrefix(flags: Partial<Record<keyof typeof PRICE_PREFIX_SYMBOL_MAP, boolean>>): string {
  return (Object.keys(PRICE_PREFIX_SYMBOL_MAP) as Array<keyof typeof PRICE_PREFIX_SYMBOL_MAP>)
    .filter(key => flags[key])
    .map(key => PRICE_PREFIX_SYMBOL_MAP[key])
    .join("");
}

/**
 * Generates a unique ID for JSON-RPC requests.
 *
 * Combines a timestamp with a cryptographically secure random value
 * to ensure time ordering while preventing collisions during concurrent requests.
 */
export function generateJsonRpcRequestId(): number {
  const array = new Uint16Array(1);
  crypto.getRandomValues(array);
  return Date.now() * 100000 + array[0];
}
