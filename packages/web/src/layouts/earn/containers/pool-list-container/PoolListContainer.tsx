import { useAtom, useAtomValue } from "jotai";
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { EARN_POOL_LIST_SIZE } from "@constants/table.constant";
import useClickOutside from "@hooks/common/use-click-outside";
import useCustomRouter from "@hooks/common/use-custom-router";
import useDebounce from "@hooks/common/use-debounce";
import { useRetainedPoolTotal } from "@hooks/pool/data/use-retained-pool-total";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { useGetAllTokenPrices } from "@query/token";
import { PoolPageParams } from "@repositories/pool/pool-repository";
import { CommonState, ThemeState } from "@states/index";
import { checkGnotPath } from "@utils/common";

import PoolList from "../../components/pool-list/PoolList";
import { PoolSortOption, POOL_TYPE, TABLE_HEAD, SortDirection } from "../../components/pool-list/types";

const getSortBy = (key: TABLE_HEAD): NonNullable<PoolPageParams["sortBy"]> => {
  switch (key) {
    case TABLE_HEAD.POOL_NAME:
      return "name";
    case TABLE_HEAD.VOLUME:
      return "volume24h";
    case TABLE_HEAD.FEES:
      return "fees24h";
    case TABLE_HEAD.APR:
      return "apr";
    default:
      return "tvl";
  }
};

const PoolListContainer: React.FC = () => {
  const [poolType, setPoolType] = useState<POOL_TYPE>(POOL_TYPE.ALL);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [sortOption, setSortOption] = useState<PoolSortOption>({
    key: TABLE_HEAD.TVL,
    direction: SortDirection.DESC,
  });
  const [searchIcon, setSearchIcon] = useState(false);
  const [breakpoint] = useAtom(CommonState.breakpoint);
  const router = useCustomRouter();
  const [componentRef, isClickOutside, setIsInside] = useClickOutside();
  const { data: tokenPrices = {} } = useGetAllTokenPrices();
  const { getGnotPath } = useGnotToGnot();
  const themeKey = useAtomValue(ThemeState.themeKey);
  const searchTerm = keyword.trim();
  const debouncedSearch = useDebounce(searchTerm, 300);
  const searchPending = searchTerm !== debouncedSearch;

  const { data, isFetched, isSuccess, isError, refetch } = useGetPoolPage(
    {
      page,
      limit: EARN_POOL_LIST_SIZE,
      search: debouncedSearch || undefined,
      incentivized: poolType === POOL_TYPE.ALL ? undefined : poolType === POOL_TYPE.INCENTIVIZED,
      sortBy: getSortBy(sortOption.key),
      sortDir: sortOption.direction,
    },
    { enabled: !searchPending },
  );
  const filterKey = JSON.stringify([searchTerm, poolType, sortOption.key, sortOption.direction]);
  const totalCount = useRetainedPoolTotal(filterKey, !searchPending ? data?.totalCount : undefined);
  const totalPage = Math.ceil(totalCount / EARN_POOL_LIST_SIZE);
  const maxPage = Math.max(1, totalPage);

  useEffect(() => {
    if (!keyword && isClickOutside) {
      setSearchIcon(false);
    }
  }, [isClickOutside, keyword]);

  useEffect(() => {
    if (!searchPending && isSuccess && data && page > maxPage) {
      setPage(maxPage);
    }
  }, [data, isSuccess, maxPage, page, searchPending]);

  const pools = useMemo(() => {
    return (data?.items ?? []).map(pool => {
      const item = PoolMapper.toListInfo(pool);
      const displayA = getGnotPath(item.tokenA);
      const displayB = getGnotPath(item.tokenB);
      const tokenA = {
        ...item.tokenA,
        name: displayA.name,
        symbol: displayA.symbol,
        displaySymbol: displayA.displaySymbol,
        logoURI: displayA.logoURI,
      };
      const tokenB = {
        ...item.tokenB,
        name: displayB.name,
        symbol: displayB.symbol,
        displaySymbol: displayB.displaySymbol,
        logoURI: displayB.logoURI,
      };
      return {
        ...item,
        tokenA,
        tokenB,
        apr:
          !tokenPrices[checkGnotPath(tokenA.priceID)]?.usd || !tokenPrices[checkGnotPath(tokenB.priceID)]?.usd
            ? ""
            : item.apr,
        tokenAPriceGrade: tokenPrices[checkGnotPath(tokenA.path)]?.priceGradeType || TOKEN_PRICE_GRADE_TYPE.NONE,
        tokenBPriceGrade: tokenPrices[checkGnotPath(tokenB.path)]?.priceGradeType || TOKEN_PRICE_GRADE_TYPE.NONE,
      };
    });
  }, [data, getGnotPath, tokenPrices]);

  const routeItem = (id: string) => {
    router.movePageWithPoolPath("POOL", id);
  };

  const onTogleSearch = () => {
    setSearchIcon(prev => !prev);
    setIsInside(true);
  };

  const changePoolType = useCallback((newType: string) => {
    const type =
      newType === POOL_TYPE.INCENTIVIZED || newType === POOL_TYPE.NONE_INCENTIVIZED ? newType : POOL_TYPE.ALL;
    setPoolType(type);
    setPage(1);
  }, []);

  const handleSearch = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
    setPage(1);
  }, []);

  const movePage = useCallback((newPage: number) => {
    setPage(newPage);
  }, []);

  const handleSort = useCallback((item: TABLE_HEAD) => {
    setSortOption(previous => ({
      key: item,
      direction:
        previous.key !== item
          ? SortDirection.DESC
          : previous.direction === SortDirection.ASC
          ? SortDirection.DESC
          : SortDirection.ASC,
    }));
    setPage(1);
  }, []);

  const isSortOption = useCallback((head: TABLE_HEAD) => {
    const disableItems = ["Earn:poolList.col.incentive", "Earn:poolList.col.liquidityPlot"];
    return !disableItems.includes(head.label);
  }, []);

  return (
    <PoolList
      pools={pools}
      isFetched={!searchPending && isFetched && data !== undefined && page <= maxPage}
      isError={isError && !searchPending && !data}
      onRetry={() => void refetch()}
      poolType={poolType}
      changePoolType={changePoolType}
      search={handleSearch}
      keyword={keyword}
      currentPage={Math.min(page, maxPage)}
      totalPage={totalPage}
      movePage={movePage}
      sortOption={sortOption}
      sort={handleSort}
      isSortOption={isSortOption}
      breakpoint={breakpoint}
      routeItem={routeItem}
      searchIcon={searchIcon}
      onTogleSearch={onTogleSearch}
      searchRef={componentRef}
      themeKey={themeKey}
    />
  );
};

export default PoolListContainer;
