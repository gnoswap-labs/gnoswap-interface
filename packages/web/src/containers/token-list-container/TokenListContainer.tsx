import TokenList from "@components/home/token-list/TokenList";
import { MATH_NEGATIVE_TYPE, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import { MAIN_TOKEN_LIST_SIZE } from "@constants/table.constant";
import useDebounce from "@hooks/common/use-debounce";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { type TokenInfo } from "@models/token/token-info";
import { isNativeToken } from "@models/token/token-model";
import { type TokenPairInfo } from "@models/token/token-pair-info";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { useGetMarketTokens } from "@query/token";
import { MarketTokenSort } from "@repositories/token";
import { TokenState } from "@states/index";
import { useAtom } from "jotai";
import { checkPositivePrice } from "@utils/common";
import { formatOtherPrice, formatPrice } from "@utils/new-number-utils";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ValuesType } from "utility-types";
import { getLast7dGraphStatus } from "./token-list-graph-status";

interface NegativeStatusType {
  status: MATH_NEGATIVE_TYPE;
  value: string;
}
export interface MostLiquidPool {
  tokenPair: TokenPairInfo;
  feeRate: string;
}

export interface Token {
  path: string;
  token: TokenInfo;
  price: string;
  priceOf1d: NegativeStatusType;
  priceOf7d: NegativeStatusType;
  priceOf30d: NegativeStatusType;
  marketCap: string;
  liquidity: string;
  volume24h: string;
  mostLiquidPool?: MostLiquidPool;
  last7days: number[];
  idx: number;
  graphStatus: MATH_NEGATIVE_TYPE;
  isNative: boolean;
  priceGradeType: TOKEN_PRICE_GRADE_TYPE;
}

export interface SortOption {
  key: TABLE_HEAD;
  direction: "asc" | "desc";
  firstActive?: boolean;
}

export const TABLE_HEAD = {
  INDEX: "#",
  NAME: "Main:tokenList.header.nameCol",
  PRICE: "Main:tokenList.header.priceCol",
  PRICE_OF_1D: "1d",
  PRICE_OF_7D: "7d",
  PRICE_OF_30D: "30d",
  MARKET_CAP: "Main:tokenList.header.marketCapCol",
  LIQUIDITY: "TVL",
  VOLUME: "Main:tokenList.header.volumeCol",
  MOST_LIQUID_POOL: "Main:tokenList.header.mostLiquidCol",
  LAST_7_DAYS: "Main:tokenList.header.last7daysCol",
} as const;

export const TABLE_HEAD_MOBILE = {
  NAME: "Main:tokenList.header.nameCol",
  PRICE: "Main:tokenList.header.priceCol",
} as const;

export type TABLE_HEAD = ValuesType<typeof TABLE_HEAD>;

export const TOKEN_TYPE = {
  ALL: "All",
  GRC20: "GRC20",
} as const;
export type TOKEN_TYPE = ValuesType<typeof TOKEN_TYPE>;

export const createDummyTokenList = (): Token[] => [
  {
    priceGradeType: "ORACLE",
    path: Math.floor(Math.random() * 50 + 1).toString(),
    token: {
      path: "1",
      name: "Bitcoin",
      symbol: "BTC",
      displaySymbol: "BTC",
      logoURI: "https://s2.coinmarketcap.com/static/img/coins/64x64/1.png",
    },
    price: "$12,090.09",
    priceOf1d: {
      status: MATH_NEGATIVE_TYPE.POSITIVE,
      value: "12.08%",
    },
    priceOf7d: {
      status: MATH_NEGATIVE_TYPE.NEGATIVE,
      value: "19.92%",
    },
    priceOf30d: {
      status: MATH_NEGATIVE_TYPE.NEGATIVE,
      value: "19.12%",
    },
    marketCap: "$311,421,241,255",
    liquidity: "$1,421,241,255",
    volume24h: "$311,421,241",
    mostLiquidPool: {
      tokenPair: {
        tokenA: {
          path: Math.floor(Math.random() * 50 + 1).toString(),
          name: "HEX",
          symbol: "HEX",
          displaySymbol: "HEX",
          logoURI:
            "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39/logo.png",
        },
        tokenB: {
          path: Math.floor(Math.random() * 50 + 1).toString(),
          name: "USDCoin",
          symbol: "USDC",
          displaySymbol: "USDC",
          logoURI:
            "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png",
        },
      },
      feeRate: "0.05%",
    },
    last7days: Array.from({ length: 40 }, () => Math.round(Math.random() * 100)),
    idx: 1,
    graphStatus: MATH_NEGATIVE_TYPE.POSITIVE,
    isNative: false,
  },
];

const SORT_BY: Partial<Record<TABLE_HEAD, MarketTokenSort>> = {
  [TABLE_HEAD.NAME]: "name",
  [TABLE_HEAD.PRICE]: "price",
  [TABLE_HEAD.PRICE_OF_1D]: "change1d",
  [TABLE_HEAD.PRICE_OF_7D]: "change7d",
  [TABLE_HEAD.PRICE_OF_30D]: "change30d",
  [TABLE_HEAD.MARKET_CAP]: "marketCap",
  [TABLE_HEAD.LIQUIDITY]: "liquidity",
  [TABLE_HEAD.VOLUME]: "volume24h",
};

const TokenListContainer: React.FC = () => {
  const [tokenType, setTokenType] = useState<TOKEN_TYPE>(TOKEN_TYPE.ALL);
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebounce(keyword, 300);
  const [showUnverifiedTokens, setShowUnverifiedTokens] = useAtom(TokenState.showUnverifiedTokens);
  const [sortOption, setSortOption] = useState<SortOption>({
    key: TABLE_HEAD.VOLUME,
    direction: "desc",
    firstActive: false,
  });
  const filterKey = JSON.stringify([
    tokenType,
    debouncedKeyword,
    showUnverifiedTokens,
    sortOption.key,
    sortOption.direction,
  ]);
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const [knownPageCount, setKnownPageCount] = useState<{ filterKey: string; totalPage: number } | null>(null);
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const { breakpoint } = useWindowSize();
  const { getGnotPath } = useGnotToGnot();

  useEffect(() => {
    setPagination({ filterKey, page: 1 });
  }, [filterKey]);

  const {
    data,
    error,
    isFetched: isFetchedTokens,
    isFetchedAfterMount,
    refetch,
  } = useGetMarketTokens({
    page,
    limit: MAIN_TOKEN_LIST_SIZE,
    keyword: debouncedKeyword,
    showUnverified: showUnverifiedTokens,
    type: tokenType === TOKEN_TYPE.GRC20 ? "grc20" : undefined,
    sortBy: SORT_BY[sortOption.key] ?? "volume24h",
    order: sortOption.direction,
  });
  const responsePages = data && Math.ceil(data.totalCount / MAIN_TOKEN_LIST_SIZE);
  const confirmed = isFetchedAfterMount && !error;
  const totalPage =
    knownPageCount?.filterKey === filterKey && (!confirmed || responsePages === undefined)
      ? knownPageCount.totalPage
      : responsePages ?? 0;
  const awaitingEmptyPage = !error && !confirmed && data?.tokens.length === 0 && page <= totalPage;

  useEffect(() => {
    if (responsePages !== undefined && confirmed) {
      setKnownPageCount(previous =>
        previous?.filterKey === filterKey && previous.totalPage === responsePages
          ? previous
          : { filterKey, totalPage: responsePages },
      );
      const lastPage = Math.max(1, responsePages);
      if (page > lastPage) {
        setPagination({ filterKey, page: lastPage });
      }
    }
  }, [confirmed, filterKey, page, responsePages]);

  const changeTokenType = useCallback((newType: string) => {
    setTokenType(newType === TOKEN_TYPE.GRC20 ? TOKEN_TYPE.GRC20 : TOKEN_TYPE.ALL);
  }, []);

  const search = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
  }, []);

  const movePage = useCallback(
    (newPage: number) => {
      setKnownPageCount({ filterKey, totalPage });
      setPagination({ filterKey, page: newPage });
    },
    [filterKey, totalPage],
  );

  const toggleShowUnverifiedTokens = useCallback(() => {
    setShowUnverifiedTokens(prev => !prev);
  }, [setShowUnverifiedTokens]);

  const isSortOption = useCallback((head: TABLE_HEAD) => {
    return head in SORT_BY;
  }, []);

  const sort = useCallback((item: TABLE_HEAD) => {
    setSortOption(prev => ({
      key: item,
      direction:
        prev.key !== item ? (item === TABLE_HEAD.NAME ? "asc" : "desc") : prev.direction === "asc" ? "desc" : "asc",
      firstActive: false,
    }));
  }, []);

  const rows = useMemo(
    () =>
      (data?.tokens ?? []).map(({ token: item, price, poolTokens }, index): Token => {
        const poolParts = price.mostLiquidityPool?.split(":") ?? [];
        const [pathA, pathB, fee] = poolParts;
        const feeRate = SwapFeeTierInfoMap[`FEE_${fee}` as SwapFeeTierType]?.rateStr;
        const tokenA = poolTokens.find(token => token.path === pathA);
        const tokenB = poolTokens.find(token => token.path === pathB);
        const mostLiquidPool =
          poolParts.length === 3 && pathA && pathB && pathA !== pathB && feeRate && tokenA && tokenB
            ? {
                tokenPair: {
                  tokenA: { ...getGnotPath(tokenA), path: tokenA.path },
                  tokenB: { ...getGnotPath(tokenB), path: tokenB.path },
                },
                feeRate,
              }
            : undefined;
        const data1day = checkPositivePrice(price.pricesBefore?.latestPrice, price.pricesBefore?.price1d);
        const data7day = checkPositivePrice(price.pricesBefore?.latestPrice, price.pricesBefore?.price7d);
        const data30D = checkPositivePrice(price.pricesBefore?.latestPrice, price.pricesBefore?.price30d);
        const last7days = [
          ...[...(price.last7d || [])]
            .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
            .map(point => Number(point.price || 0)),
          ...(price.pricesBefore?.latestPrice ? [Number(price.pricesBefore.latestPrice)] : []),
        ];

        return {
          path: item.path,
          token: {
            path: item.path,
            name: item.name,
            symbol: item.symbol,
            displaySymbol: item.displaySymbol,
            logoURI: item.logoURI,
          },
          priceGradeType: price.priceGradeType,
          mostLiquidPool,
          last7days,
          marketCap: price.marketCap ? `$${Math.floor(Number(price.marketCap || 0)).toLocaleString()}` : "-",
          liquidity: formatOtherPrice(price.lockedTokensUsd, { decimals: 0, isKMB: false }),
          volume24h: formatOtherPrice(price.volumeUsd24h, { decimals: 0, isKMB: false }),
          price: price.usd ? formatPrice(price.usd, { isKMB: false, forcedDecimals: true }) : "--",
          priceOf1d: {
            status: data1day.status,
            value:
              data1day.percentDisplay !== "-" ? data1day.percentDisplay.replace(/[+-]/g, "") : data1day.percentDisplay,
          },
          priceOf7d: {
            status: data7day.status,
            value:
              data7day.percentDisplay !== "-" ? data7day.percentDisplay.replace(/[+-]/g, "") : data7day.percentDisplay,
          },
          priceOf30d: {
            status: data30D.status,
            value:
              data30D.percentDisplay !== "-" ? data30D.percentDisplay.replace(/[+-]/g, "") : data30D.percentDisplay,
          },
          idx: (page - 1) * MAIN_TOKEN_LIST_SIZE + index + 1,
          graphStatus: getLast7dGraphStatus(last7days),
          isNative: isNativeToken(item),
        };
      }),
    [data, getGnotPath, page],
  );

  return (
    <TokenList
      tokens={rows}
      isFetched={isFetchedTokens && !awaitingEmptyPage}
      error={rows.length ? null : error}
      onRetry={() => void refetch()}
      tokenType={tokenType}
      sortOption={sortOption}
      changeTokenType={changeTokenType}
      search={search}
      keyword={keyword}
      currentPage={page}
      totalPage={totalPage}
      movePage={movePage}
      isSortOption={isSortOption}
      sort={sort}
      breakpoint={breakpoint}
      showUnverifiedTokens={showUnverifiedTokens}
      toggleShowUnverifiedTokens={toggleShowUnverifiedTokens}
    />
  );
};

export default TokenListContainer;
