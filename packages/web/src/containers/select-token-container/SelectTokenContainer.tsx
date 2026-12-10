import BigNumber from "bignumber.js";
import { useAtom, useAtomValue } from "jotai";
import React, { useCallback, useMemo, useState } from "react";

import SelectToken from "@components/common/select-token/SelectToken";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useTokenWarningModal } from "@hooks/token/ui/use-token-warning-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isTokenTradable, TokenModel } from "@models/token/token-model";
import { useGetTradableTokens } from "@query/token";
import { ThemeState, TokenState } from "@states/index";
import { parseJson } from "@utils/common";
import { DEFAULT_TOKEN_PATHS, SelectTokenSortable, compareSelectTokens } from "@utils/token-sort";
import { isXgnsToken } from "@utils/token-restrictions";
import { keepVerified } from "@utils/token-verification-filter";

interface SelectTokenContainerProps {
  changeToken?: (token: TokenModel) => void;
  callback?: (value: boolean) => void;
  additionalTokens?: TokenModel[];
  /** Lists only tokens the API reports as tradable, for selectors that choose tokens to trade. */
  tradableOnly?: boolean;
  /** Keeps xGNS out of the list, for selectors that cannot use it. */
  excludeXgns?: boolean;
}

const EMPTY_ADDITIONAL_TOKENS: TokenModel[] = [];
const EMPTY_TOKENS: TokenModel[] = [];

const SelectTokenContainer: React.FC<SelectTokenContainerProps> = ({
  changeToken,
  callback,
  additionalTokens = EMPTY_ADDITIONAL_TOKENS,
  tradableOnly = false,
  excludeXgns = false,
}) => {
  const { breakpoint } = useWindowSize();
  const { tokens: allTokens, displayBalanceStringMap, getTokenUSDPrice } = useTokenData(true);
  // Its own query, so selectors that do not ask for it never request the tradable list.
  const { data: { tokens: tradableTokens = EMPTY_TOKENS } = {}, isFetched: isFetchedTradableTokens } =
    useGetTradableTokens(true, { enabled: tradableOnly });
  const tokens = tradableOnly ? tradableTokens : allTokens;
  const [keyword, setKeyword] = useState("");
  const [showUnverified, setShowUnverified] = useAtom(TokenState.showUnverifiedTokens);
  const clearModal = useClearModal();
  const themeKey = useAtomValue(ThemeState.themeKey);
  const recentsData = useAtomValue(TokenState.selectRecents);
  const { isSwitchNetwork } = useWallet();
  const availableTokens = useMemo(() => {
    const tokenPaths = new Set(tokens.map(token => token.path));
    const extras = additionalTokens.filter(token => !tokenPaths.has(token.path) && (!tradableOnly || isTokenTradable(token)));
    const merged = [...tokens, ...extras];
    return excludeXgns ? merged.filter(token => !isXgnsToken(token)) : merged;
  }, [additionalTokens, excludeXgns, tokens, tradableOnly]);

  const visibleTokens = useMemo(
    () => keepVerified(availableTokens, showUnverified),
    [availableTokens, showUnverified],
  );

  // Resolve stored recents to current token models so verification status stays fresh.
  const recents = useMemo(() => {
    const recentTokens: TokenModel[] = parseJson(recentsData ? recentsData : "[]");
    return recentTokens.flatMap(recentToken => availableTokens.find(token => token.path === recentToken.path) ?? []);
  }, [availableTokens, recentsData]);

  const close = useCallback(() => {
    clearModal();
    callback?.(true);
  }, [clearModal, callback]);

  const { openModal: openWarningModal } = useTokenWarningModal({
    onClickConfirm: (value: TokenModel) => {
      changeToken?.(value);
      close();
    },
    onClickClose: () => {
      // just close
    },
  });

  useEscCloseModal(close);

  const defaultTokens = useMemo(() => {
    return DEFAULT_TOKEN_PATHS.flatMap(path => visibleTokens.find(token => token.path === path) ?? []);
  }, [visibleTokens]);

  const sortedTokens = useMemo(() => {
    const temp: SelectTokenSortable[] = visibleTokens.map((item: TokenModel) => {
      const tokenBalance = displayBalanceStringMap[item.path] ?? displayBalanceStringMap[item.priceID];
      const balance = BigNumber(tokenBalance ?? "");
      if (balance.isNaN() || balance.isLessThanOrEqualTo(0)) {
        return { ...item, usdValue: 0, balance: 0 };
      }
      const usdValue = getTokenUSDPrice(item.priceID, balance.toString());
      return { ...item, usdValue: usdValue || 0, balance: balance.toNumber() };
    });
    return temp.sort(compareSelectTokens);
  }, [visibleTokens, displayBalanceStringMap, getTokenUSDPrice]);

  // Sorting is kept separate so typing a keyword only filters.
  const filteredTokens = useMemo(() => {
    const lowerKeyword = keyword.toLowerCase();
    return sortedTokens.filter(
      token =>
        token.name.toLowerCase().includes(lowerKeyword) ||
        token.symbol.toLowerCase().includes(lowerKeyword) ||
        token.path.toLowerCase().includes(lowerKeyword),
    );
  }, [sortedTokens, keyword]);

  const selectToken = useCallback(
    (token: TokenModel) => {
      if (!changeToken) {
        return;
      }
      if (token.path && token.logoURI) {
        changeToken(token);
        close();
      } else {
        openWarningModal(token);
      }
    },
    [changeToken, close, openWarningModal],
  );

  const changeKeyword = useCallback((keyword: string) => {
    setKeyword(keyword);
  }, []);

  return (
    <SelectToken
      keyword={keyword}
      defaultTokens={defaultTokens}
      tokens={filteredTokens}
      tokenPrices={displayBalanceStringMap}
      changeKeyword={changeKeyword}
      changeToken={selectToken}
      close={close}
      themeKey={themeKey}
      breakpoint={breakpoint}
      recents={recents}
      isSwitchNetwork={isSwitchNetwork}
      showUnverified={showUnverified}
      isLoading={tradableOnly && !isFetchedTradableTokens}
      toggleShowUnverified={() => setShowUnverified(prev => !prev)}
    />
  );
};

export default SelectTokenContainer;
