/* eslint-disable @typescript-eslint/no-explicit-any */
import { SwapFeeTierMaxPriceRangeMap, SwapFeeTierType } from "@constants/option.constant";
import { TokenModel } from "@models/token/token-model";
import { tickToSqrtPriceX96 } from "./math.utils";
import {
  BroadcastMessageData,
  calculateSlippageLimitAmount,
  feeBoostRateByPrices,
  formatRouterFeeStr,
  getDepositAmountsByAmountA,
  getDepositAmountsByAmountB,
  getSwappedTokenData,
  isEndTickBy,
  priceToBoundedTick,
  priceToNearTick,
  priceToSqrtX96,
  priceX96ToNearTick,
  sqrtPriceX96ToTick,
  priceToTick,
  SwapResponse,
  tickToPrice,
} from "./swap-utils";

describe("tick convert to price", () => {
  test("0 to 1", () => {
    const tick = 0;
    expect(tickToPrice(tick)).toBe(1);
  });

  test("10000 to 2.718145926825225", () => {
    const tick = 10000;
    expect(tickToPrice(tick)).toBe(2.718145926825225);
  });

  test("10001 to 2.7184177414179076", () => {
    const tick = 10001;
    expect(tickToPrice(tick)).toBe(2.7184177414179076);
  });

  test("100000 to 22015.456048552198", () => {
    const tick = 100000;
    expect(tickToPrice(tick)).toBe(22015.456048552198);
  });
});

describe("tick convert to sqrtPriceX96", () => {
  test("-5120 to 61334630738499455555414115609", () => {
    const tick = -5120;
    expect(tickToSqrtPriceX96(tick).toString()).toBe("61334630738499455555414115609");
  });

  test("10000 to 2.718145926825225", () => {
    const tick = 10000;
    expect(tickToPrice(tick)).toBe(2.718145926825225);
  });

  test("10001 to 2.7184177414179076", () => {
    const tick = 10001;
    expect(tickToPrice(tick)).toBe(2.7184177414179076);
  });

  test("100000 to 22015.456048552198", () => {
    const tick = 100000;
    expect(tickToPrice(tick)).toBe(22015.456048552198);
  });
});

describe("price convert to tick", () => {
  test("1 to 0", () => {
    const price = 1;
    expect(priceToTick(price)).toBe(0);
  });

  test("1.6486800559311758 to 5000", () => {
    const price = 1.6486800559311758;
    expect(priceToTick(price)).toBe(5000);
  });

  test("a price above the 5000/5001 midpoint rounds to 5001", () => {
    const price = 1.6487624878733;
    expect(priceToTick(price)).toBe(5001);
  });

  test("0.60651549714 to -5001", () => {
    const price = 0.60651549714;
    expect(priceToTick(price)).toBe(-5001);
  });
});

describe("price convert to near tick", () => {
  test("1 to 0", () => {
    const price = 1;
    const tickSpacing = 1;
    expect(priceToNearTick(price, tickSpacing)).toBe(0);
  });

  test("distinguishes exact prices just below and above the 5001/5002 midpoint", () => {
    expect(priceToNearTick("1.6489273641220126", 1)).toBe(5001);
    expect(priceToNearTick("1.6489273641220127", 1)).toBe(5002);
  });

  test("0.60651549714 to -5001", () => {
    const price = 0.60651549714;
    const tickSpacing = 1;
    expect(priceToNearTick(price, tickSpacing)).toBe(-5001);
  });

  test("0.60651549714 to -5004", () => {
    const price = 0.60651549714;
    const tickSpacing = 4;
    expect(priceToNearTick(price, tickSpacing)).toBe(-5000);
  });
});

describe("fixed point transaction price math", () => {
  it("takes the integer square root without a floating-point price round trip", () => {
    expect(priceToSqrtX96("1")).toBe(79228162514264337593543950336n);
    expect(priceToSqrtX96("4")).toBe(158456325028528675187087900672n);
    expect(priceToSqrtX96("1.0000000000000000000000000001")).toBe(79228162514264337593543950339n);
    expect(priceToSqrtX96("9007199254740993")).toBeGreaterThan(priceToSqrtX96("9007199254740992"));
    expect(priceToSqrtX96("NaN")).toBe(0n);
  });

  it("selects ticks on either side of a sub-number-precision midpoint", () => {
    expect(priceToTick("1.0000499987500624960940233")).toBe(0);
    expect(priceToTick("1.0000499987500624960940235")).toBe(1);
    expect(priceToNearTick(tickToPrice(-60), 60)).toBe(-60);
    expect(priceToNearTick(tickToPrice(-887220), 60)).toBe(-887220);
    expect(priceToNearTick(tickToPrice(887220), 60)).toBe(887220);
    expect(priceToNearTick(tickToPrice(60), 60)).toBe(60);
  });

  it("uses the on-chain sqrt ratio, including exact boundaries, for liquidity amounts", () => {
    const lower = tickToPrice(-100);
    const upper = tickToPrice(100);
    const middle = tickToSqrtPriceX96(0);
    const deposit = getDepositAmountsByAmountA(1000, middle, lower, upper, 10000000000000001n);
    expect(deposit.amountA).toBe(10000000000000001n);
    expect(deposit.amountB).toBeGreaterThan(0n);
    expect(getDepositAmountsByAmountA(1, tickToSqrtPriceX96(100), lower, upper, 1n))
      .toEqual({ amountA: 0n, amountB: 0n });
    expect(getDepositAmountsByAmountB(1, tickToSqrtPriceX96(-100), lower, upper, 1n))
      .toEqual({ amountA: 0n, amountB: 0n });
  });

  it("maps raw Q96 prices to protocol ticks without conversion through number", () => {
    const ratio = tickToSqrtPriceX96(5000);
    expect(sqrtPriceX96ToTick(ratio)).toBe(5000);
    expect(sqrtPriceX96ToTick(ratio - 1n)).toBe(4999);
    expect(priceX96ToNearTick(tickToSqrtPriceX96(-120), 60)).toBe(-120);
  });
});

describe("price convert to bounded tick", () => {
  const boundaryCases: { feeTier: SwapFeeTierType; minTick: number; maxTick: number }[] = [
    { feeTier: "FEE_100", minTick: -887272, maxTick: 887272 },
    { feeTier: "FEE_500", minTick: -887270, maxTick: 887270 },
    { feeTier: "FEE_3000", minTick: -887220, maxTick: 887220 },
    { feeTier: "FEE_10000", minTick: -887200, maxTick: 887200 },
  ];

  test.each(boundaryCases)("clamps prices outside %s fee-tier bounds", ({ feeTier, minTick, maxTick }) => {
    const { minPrice, maxPrice } = SwapFeeTierMaxPriceRangeMap[feeTier];

    expect(priceToBoundedTick(0, feeTier)).toBe(minTick);
    expect(priceToBoundedTick(minPrice / 2, feeTier)).toBe(minTick);
    expect(priceToBoundedTick(minPrice, feeTier)).toBe(minTick);
    expect(priceToBoundedTick(maxPrice, feeTier)).toBe(maxTick);
    expect(priceToBoundedTick(maxPrice * 2, feeTier)).toBe(maxTick);
  });

  test("keeps in-range prices within the fee-tier tick bounds", () => {
    expect(priceToBoundedTick(1, "FEE_100")).toBe(0);
    expect(priceToBoundedTick(1, "FEE_500")).toBe(0);
  });
});

describe("fee boost by prices", () => {
  test("0 ~ 2 tick price to 20001.50", () => {
    const minTick = 0;
    const maxTick = 2;
    const minPrice = tickToPrice(minTick);
    const maxPrice = tickToPrice(maxTick);
    const feeBoost = feeBoostRateByPrices(minPrice, maxPrice);
    expect(feeBoost).toBe("20001.50");
  });

  test("Active, 0.3050333395159978 ~ 0.9151000185479934 tick price to 4.16", () => {
    // current price: 0.6100666790319956
    const minPrice = 0.3050333395159978;
    const maxPrice = 0.9151000185479934;
    const feeBoost = feeBoostRateByPrices(minPrice, maxPrice);
    expect(feeBoost).toBe("4.16");
  });

  test("Passive, 0.3050333395159978 ~ 1.2201333580639913 tick price to 3.41", () => {
    // current price: 0.6100666790319956
    const minPrice = 0.3050333395159978;
    const maxPrice = 1.2201333580639913;
    const feeBoost = feeBoostRateByPrices(minPrice, maxPrice);
    expect(feeBoost).toBe("3.41");
  });

  test("0.8976, 1.1041 to 19.82", () => {
    const feeBoost = feeBoostRateByPrices(0.8976, 1.1041);
    expect(feeBoost).toBe("19.82");
  });
});

describe("determine end tick", () => {
  test("tick -887272 and fee 100 is end tick", () => {
    const tick = -887272;
    const fee = "100";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 887272 and fee 100 is end tick", () => {
    const tick = 887272;
    const fee = "100";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 0 and fee 100 is not end tick", () => {
    const tick = 0;
    const fee = "100";
    expect(isEndTickBy(tick, fee)).toBeFalsy();
  });

  test("tick -887270 and fee 500 is end tick", () => {
    const tick = -887270;
    const fee = "500";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 887270 and fee 500 is end tick", () => {
    const tick = 887270;
    const fee = "500";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 0 and fee 500 is not end tick", () => {
    const tick = 0;
    const fee = "500";
    expect(isEndTickBy(tick, fee)).toBeFalsy();
  });

  test("tick -887220 and fee 3000 is end tick", () => {
    const tick = -887220;
    const fee = "3000";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 887220 and fee 3000 is end tick", () => {
    const tick = 887220;
    const fee = "3000";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 0 and fee 3000 is not end tick", () => {
    const tick = 0;
    const fee = "3000";
    expect(isEndTickBy(tick, fee)).toBeFalsy();
  });

  test("tick -887200 and fee 10000 is end tick", () => {
    const tick = -887200;
    const fee = "10000";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 887200 and fee 10000 is end tick", () => {
    const tick = 887200;
    const fee = "10000";
    expect(isEndTickBy(tick, fee)).toBeTruthy();
  });

  test("tick 0 and fee 10000 is not end tick", () => {
    const tick = 0;
    const fee = "10000";
    expect(isEndTickBy(tick, fee)).toBeFalsy();
  });
});

describe("getSwappedTokenData()", () => {
  const mockBroadcastMessage: BroadcastMessageData = {
    tokenASymbol: "GNOT",
    tokenBSymbol: "USDC",
    tokenAAmount: "100",
    tokenBAmount: "200",
  };

  describe("ExactInSwap", () => {
    it("should return original token order", () => {
      const response: SwapResponse = ["150", "300"];

      const result = getSwappedTokenData(mockBroadcastMessage, true, response);

      expect(result).toEqual({
        token0Symbol: "GNOT",
        token1Symbol: "USDC",
        token0Amount: "150",
        token1Amount: "300",
      });
    });
  });

  describe("ExactOutSwap", () => {
    it("should return swapped token order", () => {
      const response: SwapResponse = ["150", "300"];

      const result = getSwappedTokenData(mockBroadcastMessage, false, response);

      expect(result).toEqual({
        token0Symbol: "USDC",
        token1Symbol: "GNOT",
        token0Amount: "300",
        token1Amount: "150",
      });
    });

    it("should maintain correct symbol-amount relationship when swapped", () => {
      const response: SwapResponse = ["100", "200"];

      const result = getSwappedTokenData(mockBroadcastMessage, false, response);

      // When ExactOutSwap, token0 should be original tokenB
      expect(result.token0Symbol).toBe("USDC");
      expect(result.token0Amount).toBe("200"); // response[1]

      // And token1 should be original tokenA
      expect(result.token1Symbol).toBe("GNOT");
      expect(result.token1Amount).toBe("100"); // response[0]
    });
  });

  describe("edge cases", () => {
    it("should handle empty response array", () => {
      const response: SwapResponse = [];

      const result = getSwappedTokenData(mockBroadcastMessage, true, response);

      expect(result).toEqual({
        token0Symbol: "GNOT",
        token1Symbol: "USDC",
        token0Amount: "0", // default value
        token1Amount: "0", // default value
      });
    });

    it("should handle response array with only one element", () => {
      const response: SwapResponse = ["150"];

      const result = getSwappedTokenData(mockBroadcastMessage, true, response);

      expect(result).toEqual({
        token0Symbol: "GNOT",
        token1Symbol: "USDC",
        token0Amount: "150",
        token1Amount: "0", // default value for missing element
      });
    });

    it("should handle null/undefined response", () => {
      const result1 = getSwappedTokenData(mockBroadcastMessage, true, null as any);
      const result2 = getSwappedTokenData(mockBroadcastMessage, true, undefined as any);

      const expectedResult = {
        token0Symbol: "GNOT",
        token1Symbol: "USDC",
        token0Amount: "0",
        token1Amount: "0",
      };

      expect(result1).toEqual(expectedResult);
      expect(result2).toEqual(expectedResult);
    });

    it("should handle response with undefined elements", () => {
      const response: SwapResponse = [undefined as any, "300"];

      const result = getSwappedTokenData(mockBroadcastMessage, true, response);

      expect(result).toEqual({
        token0Symbol: "GNOT",
        token1Symbol: "USDC",
        token0Amount: "0", // default value for undefined
        token1Amount: "300",
      });
    });
  });

  describe("consistency validation", () => {
    it("should maintain token0/token1 relationship across different isExactIn values", () => {
      const response: SwapResponse = ["100", "200"];

      const exactInResult = getSwappedTokenData(mockBroadcastMessage, true, response);
      const exactOutResult = getSwappedTokenData(mockBroadcastMessage, false, response);

      // When isExactIn=true: token0 gets response[0], token1 gets response[1]
      expect(exactInResult.token0Amount).toBe("100"); // response[0]
      expect(exactInResult.token1Amount).toBe("200"); // response[1]

      // When isExactIn=false: token0 gets response[1], token1 gets response[0]
      expect(exactOutResult.token0Amount).toBe("200"); // response[1]
      expect(exactOutResult.token1Amount).toBe("100"); // response[0]

      // Symbols should be swapped accordingly
      expect(exactInResult.token0Symbol).toBe(mockBroadcastMessage.tokenASymbol);
      expect(exactInResult.token1Symbol).toBe(mockBroadcastMessage.tokenBSymbol);
      expect(exactOutResult.token0Symbol).toBe(mockBroadcastMessage.tokenBSymbol);
      expect(exactOutResult.token1Symbol).toBe(mockBroadcastMessage.tokenASymbol);
    });
  });
});

describe("calculateSlippageLimitAmount", () => {
  it("rounds the exact-in minimum output down", () => {
    expect(calculateSlippageLimitAmount("1", 0.5, "EXACT_IN", 6)).toBe("0.995");
    // 0.000001 * 0.995 = 0.000000995 -> floor to 0 (nothing can be guaranteed below one raw unit)
    expect(calculateSlippageLimitAmount("0.000001", 0.5, "EXACT_IN", 6)).toBe("0");
    expect(calculateSlippageLimitAmount("0.000002", 0.5, "EXACT_IN", 6)).toBe("0.000001");
  });

  it("rounds the exact-out maximum input up at an atomic-unit boundary", () => {
    // 0.000001 * 1.005 = 0.000001005 -> must become 2 raw units, not 1
    expect(calculateSlippageLimitAmount("0.000001", 0.5, "EXACT_OUT", 6)).toBe("0.000002");
    expect(calculateSlippageLimitAmount("1", 0.5, "EXACT_OUT", 6)).toBe("1.005");
    expect(calculateSlippageLimitAmount("1", 0.5, "EXACT_OUT", 2)).toBe("1.01");
  });

  it("keeps full precision for amounts above Number.MAX_SAFE_INTEGER", () => {
    // 62667447936.264477 * 0.995 = 62354110696.583154615 -> rounded down at 6 decimals
    expect(calculateSlippageLimitAmount("62667447936.264477", 0.5, "EXACT_IN", 6)).toBe("62354110696.583154");
    // 62667447936.264477 * 1.005 = 62980785175.945799385 -> rounded up at 6 decimals
    expect(calculateSlippageLimitAmount("62667447936.264477", 0.5, "EXACT_OUT", 6)).toBe("62980785175.9458");
  });

  it("preserves a fractional slippage too small for 100 minus slippage in JS", () => {
    expect(calculateSlippageLimitAmount("100000000000000000000", 1e-15, "EXACT_IN", 0))
      .toBe("99999999999999999000");
  });

  it("returns 0 for invalid input", () => {
    expect(calculateSlippageLimitAmount("abc", 0.5, "EXACT_IN", 6)).toBe("0");
    expect(calculateSlippageLimitAmount("1", NaN, "EXACT_IN", 6)).toBe("0");
    expect(calculateSlippageLimitAmount("0", 0.5, "EXACT_OUT", 6)).toBe("0");
  });
});

describe("formatRouterFeeStr", () => {
  const createToken = (symbol: string, decimals: number): TokenModel => ({
    type: "GRC20",
    chainId: "dev.gnoswap",
    createdAt: "2026-05-19T00:00:00Z",
    name: symbol,
    path: `gno.land/r/demo/${symbol.toLowerCase()}`,
    decimals,
    symbol,
    displaySymbol: symbol,
    logoURI: "",
    priceID: `gno.land/r/demo/${symbol.toLowerCase()}`,
  });
  const gns = createToken("GNS", 6);
  const summary = (routerFeeAmountRaw: string | null, tokenBPriceUSD: number | null, tokenB = gns) => ({
    tokenB,
    routerFeeAmountRaw,
    tokenBPriceUSD,
  });

  it("converts the raw fee with the output token decimals", () => {
    // The pools output 122068791; the router keeps floor(122068791 * 15 / 10000) = 183103 raw units
    expect(formatRouterFeeStr(summary("183103", null))).toBe("0.183103 GNS");
    expect(formatRouterFeeStr(summary("12345678", null, createToken("WBTC", 8)))).toBe("0.12345678 WBTC");
    expect(formatRouterFeeStr(summary("94001171904396000", null))).toBe("94,001,171,904.396 GNS");
  });

  it("prices the fee in dollars with the output token price", () => {
    expect(formatRouterFeeStr(summary("183103", 20))).toBe("$3.66");
    expect(formatRouterFeeStr(summary("1500000000", 2.5))).toBe("$3,750");
  });

  it("does not round a tiny dollar fee down to a plain amount", () => {
    expect(formatRouterFeeStr(summary("1", 1))).toBe("<$0.01");
    expect(formatRouterFeeStr(summary("10000", 1))).toBe("$0.01");
  });

  it("charges the fee to the output token in exact-out mode, where the quoted amount is the input", () => {
    const exactOut = {
      tokenA: createToken("USDC", 18),
      tokenB: gns,
      swapDirection: "EXACT_OUT" as const,
      routerFeeAmountRaw: "150000",
      tokenBPriceUSD: null,
    };

    expect(formatRouterFeeStr(exactOut)).toBe("0.15 GNS");
  });

  it("shows a true zero fee as zero", () => {
    expect(formatRouterFeeStr(summary("0", 20))).toBe("$0");
    expect(formatRouterFeeStr(summary("0", null))).toBe("0 GNS");
  });

  it("shows a dash when the quote has no usable fee amount", () => {
    expect(formatRouterFeeStr(null)).toBe("-");
    expect(formatRouterFeeStr(summary(null, 20))).toBe("-");
    expect(formatRouterFeeStr(summary("not a number", 20))).toBe("-");
  });
});
