import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import { useCallback, useEffect, useMemo } from "react";

import { EMPTY_TOKEN_PRICES, GNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CardListTokenInfo, UpDownType } from "@models/common/card-list-item-info";
import { isNativeTokenByType, TokenModel } from "@models/token/token-model";
import { useGetAllTokenPrices, useGetGrc20Balances, useGetSwapExtensionBalances, useGetTokens } from "@query/token";
import { TokenState } from "@states/index";
import { getOriginToken, swapExtensions } from "@resources/swap-extension";
import { checkPositivePrice } from "@utils/common";
import { toUnitFormat } from "@utils/number-utils";
import { makeDisplayTokenAmount, makeDisplayTokenAmountString } from "@utils/token-utils";

import { useGnotToGnot } from "./use-gnot-wugnot";

export const useTokenData = (showUnverified = true) => {
  const {
    data: { tokens = [] } = {},
    isLoading: loading,
    isFetched,
    error,
    refetch: refetchTokenList,
  } = useGetTokens(showUnverified);
  const {
    data: tokenPricesData,
    isLoading: isLoadingTokenPrice,
    isFetched: isFetchedTokenPrices,
    refetch: refetchTokenPrices,
  } = useGetAllTokenPrices();
  const tokenPrices = tokenPricesData ?? EMPTY_TOKEN_PRICES;
  const { account, availNetwork, refetchGnotBalance, gnotBalance, isInitialLoadingGnotBalance } = useWallet();
  const hasWallet = !!account?.address && availNetwork;
  const {
    data: grc20BalancesData,
    isLoading: isLoadingGrc20Balances,
    refetch: refetchGrc20Balances,
  } = useGetGrc20Balances(account?.address || "", { enabled: hasWallet });

  const enabledSwapExtensions = useMemo(
    () => swapExtensions.filter(extension => tokens.some(token => token.path === extension.grc20WrappedTokenPath)),
    [tokens],
  );
  const {
    data: swapExtensionBalances,
    errors: swapExtensionBalanceErrors,
    loading: swapExtensionBalanceLoading,
    refetch: refetchSwapExtensionBalances,
  } = useGetSwapExtensionBalances(enabledSwapExtensions, account?.address || null, account?.chainId, {
    enabled: hasWallet && enabledSwapExtensions.length > 0,
  });
  const loadingBalance = hasWallet && (isLoadingGrc20Balances || !!isInitialLoadingGnotBalance);
  const [isChangeBalancesToken, setIsChangeBalancesToken] = useAtom(TokenState.isChangeBalancesToken);
  const { getGnotPath } = useGnotToGnot();

  const gnotToken = useMemo((): TokenModel => {
    const token = tokens.find(token => token.path === "ugnot");
    if (token) {
      return token;
    }
    return GNOT_TOKEN;
  }, [tokens]);
  const swapExtensionTokens = useMemo(
    () =>
      enabledSwapExtensions
        .map(extension => getOriginToken(extension, tokens))
        .filter((token): token is TokenModel => token !== null),
    [enabledSwapExtensions, tokens],
  );
  // Read from the current wallet queries, not the unkeyed atom updated after render.
  const walletBalances = useMemo(() => {
    const balanceMap: Record<string, number | string | null> = {};
    tokens.forEach(token => {
      if (!hasWallet) {
        balanceMap[token.path] = null;
        return;
      }
      if (isNativeTokenByType(token.type)) {
        balanceMap[token.path] = gnotBalance ?? null;
        return;
      }

      balanceMap[token.path] = grc20BalancesData?.data
        ? (grc20BalancesData.data.find(balance => balance.path === token.path)?.amount ?? "0")
        : null;
    });
    return balanceMap;
  }, [gnotBalance, grc20BalancesData, hasWallet, tokens]);

  // Preserve the numeric price-ID keyed contract without retaining an unkeyed wallet snapshot.
  const balances = useMemo(() => {
    const balanceMap: Record<string, number | null> = {};
    tokens.forEach(token => {
      const balance = walletBalances[token.path];
      balanceMap[token.priceID] = balance == null ? null : Number(balance);
    });
    return balanceMap;
  }, [tokens, walletBalances]);

  const displayBalanceMap = useMemo(() => {
    const tokenBalanceMap: { [key in string]: number | null } = {};
    if (tokens.length === 0) return {};
    Object.keys(balances).forEach(key => {
      const token = tokens.find(token => token.priceID === key);
      const balance = balances[key];
      const exist = token && balance !== null && balance !== undefined;
      tokenBalanceMap[key] = exist ? makeDisplayTokenAmount(token, balance) : null;
    });
    return tokenBalanceMap;
  }, [balances, tokens]);

  /**
   * Display balances built from the raw balance strings without passing through a JS number.
   * `displayBalanceMap` rounds raw balances above Number.MAX_SAFE_INTEGER (2^53), which can
   * produce a balance slightly larger than the on-chain balance.
   */
  const displayBalanceStringMap = useMemo(() => {
    const balanceMap: { [key in string]: string | null } = {};
    if (tokens.length === 0) return {};

    tokens.forEach(token => {
      if (!hasWallet) {
        balanceMap[token.priceID] = null;
        return;
      }
      if (isNativeTokenByType(token.type)) {
        balanceMap[token.priceID] =
          gnotBalance === null || gnotBalance === undefined ? null : makeDisplayTokenAmountString(token, gnotBalance);
        return;
      }

      const rawBalance = grc20BalancesData?.data?.find(balance => balance.path === token.path)?.amount;
      balanceMap[token.priceID] = rawBalance === undefined ? null : makeDisplayTokenAmountString(token, rawBalance);
    });

    swapExtensionTokens.forEach(token => {
      const rawBalance = hasWallet ? swapExtensionBalances[token.path] : null;
      balanceMap[token.path] =
        rawBalance === null || rawBalance === undefined ? null : makeDisplayTokenAmountString(token, rawBalance);
    });

    return balanceMap;
  }, [gnotBalance, grc20BalancesData, hasWallet, swapExtensionBalances, swapExtensionTokens, tokens]);

  const trendingTokens: CardListTokenInfo[] = useMemo(() => {
    const sortedTokens = tokens
      .sort((t1: { path: string }, t2: { path: string }) => {
        if (tokenPrices[t1.path] && tokenPrices[t2.path]) {
          return BigNumber(tokenPrices[t2.path].volume).toNumber() - BigNumber(tokenPrices[t1.path].volume).toNumber();
        }
        if (tokenPrices[t2.path]) {
          return 1;
        }
        if (tokenPrices[t1.path]) {
          return -1;
        }
        return 0;
      })
      .filter((_: unknown, index: number) => index < 3);
    return sortedTokens.map(token => {
      const tokenPrice = tokenPrices[token.priceID];
      if (
        !tokenPrice ||
        BigNumber(tokenPrice.pricesBefore.latestPrice).isNaN() ||
        BigNumber(tokenPrice.pricesBefore.priceToday).isNaN()
      ) {
        return {
          token: {
            ...token,
            symbol: getGnotPath(token).symbol,
            displaySymbol: getGnotPath(token).displaySymbol,
            name: getGnotPath(token).name,
            logoURI: getGnotPath(token).logoURI,
          },
          upDown: "none",
          content: "-",
        };
      }
      const data1D = checkPositivePrice(tokenPrice.pricesBefore.latestPrice, tokenPrice.pricesBefore.priceToday);

      return {
        token: {
          ...token,
          symbol: getGnotPath(token).symbol,
          displaySymbol: getGnotPath(token).displaySymbol,
          name: getGnotPath(token).name,
          logoURI: getGnotPath(token).logoURI,
        },
        upDown: data1D.status === MATH_NEGATIVE_TYPE.POSITIVE ? "up" : "down",
        content: data1D.percentDisplay.replace(/[+-]/g, ""),
      };
    });
  }, [tokens, tokenPrices]);

  const recentlyAddedTokens: CardListTokenInfo[] = useMemo(() => {
    const sortedTokens = tokens
      .sort((t1, t2) => {
        const createTimeOfToken1 = new Date(t1.createdAt).getTime();
        const createTimeOfToken2 = new Date(t2.createdAt).getTime();
        return createTimeOfToken2 + createTimeOfToken1;
      })
      .filter((_: TokenModel) => !!_.logoURI);
    return sortedTokens
      .map(token =>
        tokenPrices[token.path]
          ? {
              token: {
                ...token,
                symbol: getGnotPath(token).symbol,
                displaySymbol: getGnotPath(token).displaySymbol,
                name: getGnotPath(token).name,
                logoURI: getGnotPath(token).logoURI,
              },
              upDown: "none" as UpDownType,
              content: `${toUnitFormat(tokenPrices[token.path].usd, true, false)}`,
            }
          : {
              token: {
                ...token,
                symbol: getGnotPath(token).symbol,
                displaySymbol: getGnotPath(token).displaySymbol,
                name: getGnotPath(token).name,
                logoURI: getGnotPath(token).logoURI,
              },
              upDown: "none" as UpDownType,
              content: "-",
            },
      )
      .filter((_: CardListTokenInfo) => _.content !== "-")
      .slice(0, 3);
  }, [tokenPrices, tokens]);

  const getTokenSymbol = useCallback(
    (tokenPath: string): string | null => {
      if (tokenPath === XGNS_TOKEN.path) {
        return XGNS_TOKEN.symbol;
      }

      const token = [...tokens, ...swapExtensionTokens].find(token => token.path === tokenPath);
      if (token) {
        return token.symbol;
      }

      return null;
    },
    [swapExtensionTokens, tokens],
  );

  const getTokenUSDPrice = useCallback(
    (tokenAId: string, amount: bigint | string | number) => {
      const tokenUSDPrice = tokenPrices[tokenAId]?.usd || "0";
      if (!tokenUSDPrice || Number.isNaN(amount)) {
        return null;
      }
      return BigNumber(amount.toString()).multipliedBy(tokenUSDPrice).toNumber();
    },
    [tokenPrices],
  );

  const getTokenPriceRate = useCallback(
    (tokenAId: string, tokenBId: string) => {
      const tokenAUSDPrice = tokenPrices[tokenAId]?.usd;
      const tokenBUSDPrice = tokenPrices[tokenBId]?.usd;
      if (!tokenAUSDPrice || !tokenBUSDPrice) {
        return null;
      }
      return BigNumber(tokenBUSDPrice).dividedBy(tokenAUSDPrice).toNumber();
    },
    [tokenPrices],
  );

  async function updateTokens() {
    refetchTokenList();
  }

  async function updateTokenPrices() {
    refetchTokenPrices();
  }

  const updateBalances = useCallback(async () => {
    if (!hasWallet) return;
    await Promise.all([refetchGnotBalance(), refetchGrc20Balances()]);
  }, [hasWallet, refetchGnotBalance, refetchGrc20Balances]);

  useEffect(() => {
    if (Object.values(balances).some(balance => balance !== null)) {
      setIsChangeBalancesToken(true);
    }
  }, [balances, setIsChangeBalancesToken]);

  return {
    gnotToken,
    tokens,
    swapExtensionTokens,
    tokenPrices,
    displayBalanceMap,
    displayBalanceStringMap,
    balances,
    walletBalances,
    rawGrc20Balances: hasWallet ? (grc20BalancesData?.data ?? undefined) : undefined,
    isLoadingGrc20Balances: hasWallet && isLoadingGrc20Balances,
    trendingTokens,
    hasBalanceData: hasWallet && gnotBalance != null && grc20BalancesData?.data != null,
    isLoadingBalanceData: isLoadingGrc20Balances || loading,
    hasTokenPriceData: tokenPricesData !== undefined,
    recentlyAddedTokens,
    getTokenSymbol,
    getTokenUSDPrice,
    getTokenPriceRate,
    updateTokens,
    updateTokenPrices,
    updateBalances,
    swapExtensionBalanceErrors,
    swapExtensionBalanceLoading,
    loading,
    loadingBalance,
    isFetched,
    isFetchedTokenPrices,
    error,
    isLoadingTokenPrice,
    isChangeBalancesToken,
    setIsChangeBalancesToken,
    refetchGrc20Balances,
    refetchSwapExtensionBalances,
  };
};
