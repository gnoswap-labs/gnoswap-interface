import { TABLE_HEAD, TOKEN_TYPE } from "@components/home/token-list/token-list.types";
import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { TokenModel } from "@models/token/token-model";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { TokenPriceModel } from "@models/token/token-price-model";
import { getTokenListPage } from "./token-list-rows";

const WUGNOT_PATH = "gno.land/r/demo/wugnot";

const makeToken = (overrides: Partial<TokenModel>): TokenModel => ({
  path: "gno.land/r/demo/token",
  type: "GRC20",
  chainId: "dev",
  name: "Token",
  symbol: "TKN",
  displaySymbol: overrides.symbol ?? "TKN",
  decimals: 6,
  logoURI: "https://example.com/tkn.png",
  createdAt: "2024-01-01T00:00:00Z",
  priceID: "gno.land/r/demo/token",
  ...overrides,
});

const makePrice = (overrides: Partial<TokenPriceModel>): TokenPriceModel =>
  ({
    usd: "1",
    volumeUsd24h: "0",
    marketCap: "0",
    lockedTokensUsd: "0",
    priceGradeType: TOKEN_PRICE_GRADE_TYPE.ORACLE,
    ...overrides,
  }) as TokenPriceModel;

const getGnotPath = (token: TokenModel | undefined) =>
  token?.path === WUGNOT_PATH
    ? { path: "ugnot", name: "Gno.land", symbol: "GNOT", displaySymbol: "GNOT", logoURI: "gnot.svg" }
    : {
        path: token?.path ?? "",
        name: token?.name ?? "",
        symbol: token?.symbol ?? "",
        displaySymbol: token?.displaySymbol ?? "",
        logoURI: token?.logoURI ?? "",
      };

describe("getTokenListPage", () => {
  it("excludes wugnot from rows while merging wugnot price data and ugnot marketCap onto GNOT", () => {
    const gnot = makeToken({ path: "ugnot", type: "Native", name: "Gno.land", symbol: "GNOT" });
    const wugnot = makeToken({ path: WUGNOT_PATH, name: "Wrapped GNOT", symbol: "wUGNOT" });
    const gns = makeToken({ path: "gno.land/r/demo/gns", name: "GnoSwap", symbol: "GNS" });

    const { pageTokens } = getTokenListPage({
      tokens: [gnot, wugnot, gns],
      tokenPrices: {
        [WUGNOT_PATH]: makePrice({ usd: "2.5", volumeUsd24h: "5000", marketCap: "999999" }),
        ugnot: makePrice({ marketCap: "123456.78" }),
        [gns.path]: makePrice({ usd: "1.2", volumeUsd24h: "1000", marketCap: "50000" }),
      },
      tokenType: TOKEN_TYPE.ALL,
      keyword: "",
      sortOption: { key: TABLE_HEAD.VOLUME, direction: "desc" },
      page: 1,
      pageSize: 10,
      wugnotPath: WUGNOT_PATH,
      getGnotPath,
    });

    expect(pageTokens.map(row => row.token.path)).toEqual(["ugnot", gns.path]);
    expect(pageTokens[0].price).toBe("$2.50");
    expect(pageTokens[0].marketCap).toBe("$123,456");
    expect(pageTokens[0].isNative).toBe(true);
  });

  it("assigns default rank idx via volume -> marketCap -> liquidity -> name tie-breakers and supports # and Name sorting", () => {
    const tokenC = makeToken({ path: "gno.land/r/demo/c", name: "Charlie", symbol: "CCC" });
    const tokenB = makeToken({ path: "gno.land/r/demo/b", name: "Bravo", symbol: "BBB" });
    const tokenA = makeToken({ path: "gno.land/r/demo/a", name: "Alpha", symbol: "AAA" });

    const tokenPrices = {
      [tokenC.path]: makePrice({ volumeUsd24h: "100", marketCap: "500", lockedTokensUsd: "10" }),
      [tokenB.path]: makePrice({ volumeUsd24h: "100", marketCap: "200", lockedTokensUsd: "50" }),
      [tokenA.path]: makePrice({ volumeUsd24h: "100", marketCap: "200", lockedTokensUsd: "50" }),
    };

    // Default tie-break order: Charlie (marketCap 500) -> Alpha (name A) -> Bravo (name B)
    const byIndexAsc = getTokenListPage({
      tokens: [tokenB, tokenC, tokenA],
      tokenPrices,
      tokenType: TOKEN_TYPE.ALL,
      keyword: "",
      sortOption: { key: TABLE_HEAD.INDEX, direction: "asc" },
      page: 1,
      pageSize: 10,
      wugnotPath: WUGNOT_PATH,
      getGnotPath,
    });
    expect(byIndexAsc.pageTokens.map(row => [row.token.name, row.idx])).toEqual([
      ["Charlie", 0],
      ["Alpha", 1],
      ["Bravo", 2],
    ]);

    // First click on NAME sets direction "desc" -> sorts A-Z; second click "asc" -> sorts Z-A
    const byNameDesc = getTokenListPage({
      tokens: [tokenB, tokenC, tokenA],
      tokenPrices,
      tokenType: TOKEN_TYPE.ALL,
      keyword: "",
      sortOption: { key: TABLE_HEAD.NAME, direction: "desc" },
      page: 1,
      pageSize: 10,
      wugnotPath: WUGNOT_PATH,
      getGnotPath,
    });
    expect(byNameDesc.pageTokens.map(row => row.token.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  it("parses valid mostLiquidityPool pairs (mapping wugnot display to GNOT) and safely handles malformed strings", () => {
    const wugnot = makeToken({ path: WUGNOT_PATH, name: "Wrapped GNOT", symbol: "wUGNOT" });
    const gns = makeToken({ path: "gno.land/r/demo/gns", name: "GnoSwap", symbol: "GNS" });
    const brokenPoolToken = makeToken({ path: "gno.land/r/demo/broken", name: "Broken", symbol: "BRK" });
    const unknownFeeToken = makeToken({ path: "gno.land/r/demo/fee", name: "Unknown Fee", symbol: "FEE" });
    const incompletePoolToken = makeToken({ path: "gno.land/r/demo/inc", name: "Incomplete", symbol: "INC" });

    const { pageTokens } = getTokenListPage({
      tokens: [wugnot, gns, brokenPoolToken, unknownFeeToken, incompletePoolToken],
      tokenPrices: {
        [gns.path]: makePrice({
          volumeUsd24h: "30",
          mostLiquidityPool: `${WUGNOT_PATH}:${gns.path}:3000`,
          last7d: [
            { time: "2026-12-02T00:00:00Z", price: "2" },
            { time: "2026-12-01T00:00:00Z", price: "1" },
          ],
          pricesBefore: {
            latestPrice: "3",
            price1d: "2",
            price7d: "1",
            price30d: "invalid",
          } as TokenPriceModel["pricesBefore"],
        }),
        [brokenPoolToken.path]: makePrice({
          volumeUsd24h: "20",
          mostLiquidityPool: `${gns.path}:unlisted_path:3000`,
        }),
        [unknownFeeToken.path]: makePrice({
          volumeUsd24h: "15",
          mostLiquidityPool: `${gns.path}:${WUGNOT_PATH}:2500`,
        }),
        [incompletePoolToken.path]: makePrice({
          volumeUsd24h: "10",
          mostLiquidityPool: "missing_second_token",
        }),
      },
      tokenType: TOKEN_TYPE.ALL,
      keyword: "",
      sortOption: { key: TABLE_HEAD.VOLUME, direction: "desc" },
      page: 1,
      pageSize: 10,
      wugnotPath: WUGNOT_PATH,
      getGnotPath,
    });

    expect(pageTokens[0].mostLiquidPool).toEqual({
      tokenPair: {
        tokenA: {
          path: WUGNOT_PATH,
          name: "Gno.land",
          symbol: "GNOT",
          displaySymbol: "GNOT",
          logoURI: "gnot.svg",
        },
        tokenB: {
          path: gns.path,
          name: "GnoSwap",
          symbol: "GNS",
          displaySymbol: "GNS",
          logoURI: "https://example.com/tkn.png",
        },
      },
      feeRate: "0.3%",
    });
    expect(pageTokens[0].last7days).toEqual([1, 2, 3]);
    expect(pageTokens[0].graphStatus).toBe(MATH_NEGATIVE_TYPE.POSITIVE);
    expect(pageTokens[0].priceOf30d).toEqual({ status: MATH_NEGATIVE_TYPE.NONE, value: "-" });

    // Pools that can't be linked are hidden: unlisted pair token, unknown fee tier, malformed string
    expect(pageTokens[1].mostLiquidPool).toBeUndefined();
    expect(pageTokens[2].mostLiquidPool).toBeUndefined();
    expect(pageTokens[3].mostLiquidPool).toBeUndefined();
  });
});
