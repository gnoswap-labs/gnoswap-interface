import { useAtomValue } from "jotai";
import { useQueries } from "@tanstack/react-query";
import React, { useCallback, useMemo, useState } from "react";

import Header from "@components/common/header/Header";
import { getSearchPoolPath, Token } from "@components/common/header/search-menu-modal/SearchMenuModal";
import { MATH_NEGATIVE_TYPE, SwapFeeTierInfoMap, SwapFeeTierType } from "@constants/option.constant";
import useRouter from "@hooks/common/use-custom-router";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import useDebounce from "@hooks/common/use-debounce";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useConnectWalletModal } from "@hooks/wallet/ui/use-connect-wallet-modal";
import { PoolModel } from "@models/pool/pool-model";
import { isNativeToken, TokenModel } from "@models/token/token-model";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { TokenPriceModel } from "@models/token/token-price-model";
import { useGetAvgBlockTime } from "@query/address";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import { poolDetailRequestOptions } from "@query/pools/pool-detail-request";
import { QUERY_KEY } from "@query/query-keys";
import { useGetAllTokenPrices, useGetTokens } from "@query/token";
import { ThemeState, TokenState } from "@states/index";
import { checkPositivePrice, parseJson } from "@utils/common";
import { formatPrice } from "@utils/new-number-utils";
import { formatAddress, formatApr } from "@utils/string-utils";

const HeaderContainer: React.FC = () => {
  const { pathname, movePageWithTokenPath, movePageWithPoolPath } = useRouter();
  const [sideMenuToggle, setSideMenuToggle] = useState(false);
  const [searchMenuToggle, setSearchMenuToggle] = useState(false);
  const [keyword, setKeyword] = useState("");
  const { breakpoint } = useWindowSize();
  const themeKey = useAtomValue(ThemeState.themeKey);

  const {
    account,
    connected,
    disconnectWallet,
    switchNetwork,
    isSwitchNetwork,
    loadingConnect,
    isLoadingGnotBalance,
    gnotBalanceRaw,
    walletType,
    resetWeb3authSession,
  } = useWallet();
  const recentsData = useAtomValue(TokenState.recents);
  const { poolRepository } = useGnoswapContext();
  const searchTerm = keyword.trim();
  const debouncedSearch = useDebounce(searchTerm, 300);
  const searchPending = searchTerm !== debouncedSearch;
  const storedRecents = useMemo<Token[]>(() => parseJson(recentsData || "[]"), [recentsData]);
  const recentPoolPaths = useMemo(
    () => storedRecents.filter(item => item.isLiquid && item.tokenB).map(getSearchPoolPath),
    [storedRecents],
  );
  const recentPoolQueries = useQueries({
    queries: recentPoolPaths.map(path => ({
      queryKey: [QUERY_KEY.poolFromDb, path],
      queryFn: ({ signal }: { signal?: AbortSignal }) =>
        poolRepository.getPoolDetailByPoolPath(path, poolDetailRequestOptions(signal)),
      enabled: searchMenuToggle && !searchTerm,
      staleTime: 5_000,
      refetchInterval: 5_000,
    })),
  });
  const { gnot, wugnotPath, getGnotPath } = useGnotToGnot();

  const displayAddress = useMemo(() => {
    if (account?.email) {
      return account.email.length > 10 ? `${account.email.slice(0, 10)}...` : account.email;
    }
    return formatAddress(account?.address || "");
  }, [account]);

  const { data: blockTimeData } = useGetAvgBlockTime();
  const poolPage = useGetPoolPage(
    { page: 1, limit: 3, search: debouncedSearch || undefined, sortBy: "tvl", sortDir: "desc" },
    { enabled: searchMenuToggle && !searchPending },
  );
  const poolList = searchPending ? [] : poolPage.data?.items ?? [];
  const { data: { tokens: listTokens = [] } = {}, isFetched, error } = useGetTokens(true, { enabled: !!searchMenuToggle });
  const { data: tokenPrices = {} } = useGetAllTokenPrices({
    enabled: !!searchMenuToggle,
  });

  const tokens: Token[] = useMemo(() => {
    return listTokens.map((item: TokenModel) => {
      const temp: TokenPriceModel = tokenPrices[item.path] ?? {};
      const isGnot = item.path === "ugnot";
      const tempWuGnot: TokenPriceModel = tokenPrices[wugnotPath] ?? {};
      const transferData = isGnot ? tempWuGnot : temp;
      const dataToday = checkPositivePrice(
        transferData.pricesBefore?.latestPrice,
        transferData.pricesBefore?.priceToday,
      );
      const price = formatPrice(transferData.usd);

      return {
        priceGradeType: transferData?.priceGradeType || TOKEN_PRICE_GRADE_TYPE.NONE,
        path: item.path,
        searchType: "",
        token: {
          path: item.path,
          name: item.name,
          symbol: item.symbol,
          displaySymbol: item.displaySymbol,
          logoURI: item.logoURI,
        },
        price: price,
        priceOf1d: {
          status: dataToday.status,
          value: dataToday.percentDisplay !== "-" ? dataToday.percentDisplay.replace(/[+-]/g, "") : "0.00%",
        },
        tokenB: {
          path: "",
          name: "",
          symbol: "",
          displaySymbol: "",
          logoURI: "",
        },
        fee: "",
        isLiquid: false,
        volume: transferData.volume ?? "0",
        liquidity: 0,
        isNative: isNativeToken(item),
      };
    });
  }, [listTokens, tokenPrices, wugnotPath]);

  const recents = useMemo(() => {
    return storedRecents.map(item => {
      if (!item.isLiquid) {
        const temp: TokenPriceModel = tokenPrices[item?.token?.path] ?? {};
        const isGnot = item?.token?.path === "ugnot";
        const tempWuGnot: TokenPriceModel = tokenPrices[wugnotPath] ?? {};
        const transferData = isGnot ? tempWuGnot : temp;
        const dataToday = checkPositivePrice(
          transferData.pricesBefore?.latestPrice,
          transferData.pricesBefore?.priceToday,
        );

        const price = formatPrice(transferData.usd);
        return {
          ...item,
          price: price,
          priceOf1d: {
            status: dataToday.status,
            value: dataToday.percentDisplay !== "-" ? dataToday.percentDisplay.replace(/[+-]/g, "") : "0.00%",
          },
        };
      } else {
        const item_ = recentPoolQueries[recentPoolPaths.indexOf(getSearchPoolPath(item))]?.data;
        if (!item_) return item;
        const price = formatPrice(item_?.tvl);
        return {
          ...item,
          apr: `${
            !item_.apr ? "-" : Number(item_.apr) > 10 ? `${item_.apr}% APR` : `${Number(item_.apr).toFixed(2)}% APR`
          }`,
          price: price,
        };
      }
    });
  }, [storedRecents, recentPoolPaths, recentPoolQueries, tokenPrices, wugnotPath]);

  const mostLiquidity: Token[] = useMemo(() => {
    return poolList.map((item: PoolModel) => {
      const price = formatPrice(item.tvl);
      const aprRate = formatApr(item.apr);

      return {
        priceGradeType: TOKEN_PRICE_GRADE_TYPE.NONE,
        path: item.poolPath,
        searchType: "popular",
        token: {
          path: item.tokenA.path,
          name: item.tokenA.name,
          symbol: getGnotPath(item.tokenA).symbol,
          displaySymbol: getGnotPath(item.tokenA).displaySymbol,
          logoURI: getGnotPath(item.tokenA).logoURI,
        },
        price: price,
        priceOf1d: {
          status: MATH_NEGATIVE_TYPE.NEGATIVE,
          value: "",
        },
        tokenB: {
          path: item.tokenB.path,
          name: item.tokenB.name,
          symbol: getGnotPath(item.tokenB).symbol,
          displaySymbol: getGnotPath(item.tokenB).displaySymbol,
          logoURI: getGnotPath(item.tokenB).logoURI,
        },
        fee: SwapFeeTierInfoMap[`FEE_${item.fee}` as SwapFeeTierType].rateStr,
        isLiquid: true,
        apr: aprRate === "-" ? aprRate : `${aprRate} APR`,
        liquidity: Number(item.tvl),
        isNative: isNativeToken(item.tokenA),
      };
    });
  }, [poolList, getGnotPath]);

  const popularTokens: Token[] = useMemo(() => {
    let temp = listTokens;
    if (searchTerm) {
      const normalizedSearch = searchTerm.toLowerCase();
      temp = listTokens.filter(
        (item: TokenModel) =>
          item.name.toLowerCase().includes(normalizedSearch) ||
          item.symbol.toLowerCase().includes(normalizedSearch) ||
          item.path.toLowerCase().includes(normalizedSearch),
      );
    }
    return temp
      .map((item: TokenModel) => {
        const temp: TokenPriceModel = tokenPrices[item.path] ?? {};
        const isGnot = item.path === "ugnot";
        const tempWuGnot: TokenPriceModel = tokenPrices[wugnotPath] ?? {};
        const transferData = isGnot ? tempWuGnot : temp;
        const dataToday = checkPositivePrice(
          transferData.pricesBefore?.latestPrice,
          transferData.pricesBefore?.price1d,
        );
        const price = formatPrice(transferData.usd);

        return {
          priceGradeType: transferData.priceGradeType,
          path: item.path,
          searchType: "",
          token: {
            path: item.path,
            name: item.name,
            symbol: item.symbol,
            displaySymbol: item.displaySymbol,
            logoURI: item.logoURI,
          },
          price: price,
          priceOf1d: {
            status: dataToday.status,
            value: dataToday.percentDisplay !== "-" ? dataToday.percentDisplay.replace(/[+-]/g, "") : "0.00%",
          },
          tokenB: {
            path: "",
            name: "",
            symbol: "",
            displaySymbol: "",
            logoURI: "",
          },
          fee: "",
          isLiquid: false,
          volume: transferData.volume ?? "0",
          liquidity: 0,
          isNative: isNativeToken(item),
        };
      })
      .sort((a, b) => Number(b.volume) - Number(a.volume))
      .slice(0, searchTerm ? 6 : Math.max(0, 6 - recents.length));
  }, [listTokens, recents.length, searchTerm, tokenPrices, wugnotPath]);

  const { openModal } = useConnectWalletModal();

  const handleESC = () => {
    setKeyword("");
    setSearchMenuToggle(false);
  };
  useEscCloseModal(handleESC);

  const onSideMenuToggle = (value: boolean) => {
    setSideMenuToggle(value);
  };

  const onSearchMenuToggle = () => {
    setKeyword("");
    setSearchMenuToggle(prev => !prev);
  };

  const search = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
  }, []);

  usePreventScroll(searchMenuToggle);

  const handleConnectWallet = useCallback(() => {
    openModal();
  }, [openModal]);

  const moveTokenPage = useCallback((path: string) => {
    movePageWithTokenPath("TOKEN", path);
  }, []);

  const movePoolPage = useCallback((path: string) => {
    movePageWithPoolPath("POOL", path);
  }, []);

  return (
    <Header
      account={account}
      connected={connected}
      connectAdenaClient={handleConnectWallet}
      disconnectWallet={disconnectWallet}
      displayAddress={displayAddress}
      pathname={pathname}
      sideMenuToggle={sideMenuToggle}
      onSideMenuToggle={onSideMenuToggle}
      searchMenuToggle={searchMenuToggle}
      onSearchMenuToggle={onSearchMenuToggle}
      tokens={tokens}
      isFetched={isFetched}
      isPoolFetched={!searchPending && poolPage.isFetched && (!poolPage.isError || !!poolPage.data)}
      isPoolError={!searchPending && poolPage.isError && !poolPage.data}
      onRetryPools={() => void poolPage.refetch()}
      error={error}
      search={search}
      keyword={keyword}
      breakpoint={breakpoint}
      themeKey={themeKey}
      switchNetwork={switchNetwork}
      isSwitchNetwork={isSwitchNetwork}
      loadingConnect={loadingConnect}
      mostLiquidity={mostLiquidity}
      popularTokens={popularTokens}
      recents={recents}
      moveTokenPage={moveTokenPage}
      movePoolPage={movePoolPage}
      gnotBalance={gnotBalanceRaw}
      isLoadingGnotBalance={isLoadingGnotBalance}
      gnotToken={gnot}
      avgBlockTime={blockTimeData?.AvgBlockTime || 2.2}
      resetWeb3authSession={resetWeb3authSession}
      walletType={walletType}
    />
  );
};

export default HeaderContainer;
