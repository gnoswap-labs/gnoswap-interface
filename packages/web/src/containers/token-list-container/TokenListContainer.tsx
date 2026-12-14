import { EMPTY_TOKEN_PRICES } from "@common/values/token-constant";
import TokenList from "@components/home/token-list/TokenList";
import {
  type SortableTableHead,
  type SortOption,
  TABLE_HEAD,
  TOKEN_TYPE,
} from "@components/home/token-list/token-list.types";
import { MAIN_TOKEN_LIST_SIZE } from "@constants/table.constant";
import { useLoading } from "@hooks/common/use-loading";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useGetAllTokenPrices, useGetTradableTokens } from "@query/token";
import { TokenState } from "@states/index";
import { useAtom } from "jotai";
import React, { useCallback, useMemo, useState } from "react";
import { getTokenListPage } from "./token-list-rows";

const TokenListContainer: React.FC = () => {
  const [tokenType, setTokenType] = useState<TOKEN_TYPE>(TOKEN_TYPE.ALL);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [showUnverifiedTokens, setShowUnverifiedTokens] = useAtom(TokenState.showUnverifiedTokens);
  const [sortOption, setSortOption] = useState<SortOption>({
    key: TABLE_HEAD.VOLUME,
    direction: "desc",
  });

  const { breakpoint } = useWindowSize();
  const { wugnotPath, getGnotPath } = useGnotToGnot();
  const { isLoadingTokens } = useLoading();

  const { data: tokenPrices = EMPTY_TOKEN_PRICES } = useGetAllTokenPrices();
  // Only tradable tokens are listed. The full token list stays untouched for the other consumers.
  const { data: { tokens = [] } = {}, isFetched: isFetchedTokens } = useGetTradableTokens(showUnverifiedTokens);

  const changeTokenType = useCallback((newType: string) => {
    setPage(1);
    setTokenType(newType === TOKEN_TYPE.GRC20 ? TOKEN_TYPE.GRC20 : TOKEN_TYPE.ALL);
  }, []);

  const search = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
    setPage(1);
  }, []);

  const toggleShowUnverifiedTokens = useCallback(() => {
    setShowUnverifiedTokens(prev => !prev);
    setPage(1);
  }, [setShowUnverifiedTokens]);

  const sort = useCallback((key: SortableTableHead) => {
    setSortOption(prev => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc",
    }));
  }, []);

  const { pageTokens, totalPage } = useMemo(
    () =>
      getTokenListPage({
        tokens,
        tokenPrices,
        tokenType,
        keyword,
        sortOption,
        page,
        pageSize: MAIN_TOKEN_LIST_SIZE,
        wugnotPath,
        getGnotPath,
      }),
    [tokens, tokenPrices, tokenType, keyword, sortOption, page, wugnotPath, getGnotPath],
  );

  return (
    <TokenList
      tokens={pageTokens}
      isFetched={isFetchedTokens && !isLoadingTokens}
      tokenType={tokenType}
      sortOption={sortOption}
      changeTokenType={changeTokenType}
      search={search}
      keyword={keyword}
      currentPage={page}
      totalPage={totalPage}
      movePage={setPage}
      sort={sort}
      breakpoint={breakpoint}
      showUnverifiedTokens={showUnverifiedTokens}
      toggleShowUnverifiedTokens={toggleShowUnverifiedTokens}
    />
  );
};

export default TokenListContainer;
