import React, { useEffect, useRef, useState } from "react";
import IconSearch from "@components/common/icons/IconSearch";
import SearchInput from "@components/common/search-input/SearchInput";
import SelectTab from "@components/common/select-tab/SelectTab";
import ShowUnverifiedTokensSwitch from "@components/common/show-unverified-tokens-switch/ShowUnverifiedTokensSwitch";
import { TOKEN_TYPE } from "@containers/token-list-container/TokenListContainer";
import { DEVICE_TYPE } from "@styles/media";
import { useTranslation } from "next-i18next";

import { TokenListHeaderwrapper, TokenTitleWrapper } from "./TokenListHeader.styles";

interface TokenListHeaderProps {
  tokenType: TOKEN_TYPE;
  changeTokenType: (newType: string) => void;
  search: (e: React.ChangeEvent<HTMLInputElement>) => void;
  keyword: string;
  breakpoint: DEVICE_TYPE;
  showUnverifiedTokens: boolean;
  toggleShowUnverifiedTokens: () => void;
}

const TokenListHeader: React.FC<TokenListHeaderProps> = ({
  tokenType,
  changeTokenType,
  search,
  keyword,
  breakpoint,
  showUnverifiedTokens,
  toggleShowUnverifiedTokens,
}) => {
  const { t } = useTranslation();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSearchOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!keyword && searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isSearchOpen, keyword]);

  return (
    <TokenListHeaderwrapper>
      <TokenTitleWrapper>
        <h2>{t("Main:tokenList.title")}</h2>
        {breakpoint !== DEVICE_TYPE.MOBILE ? (
          <SelectTab selectType={tokenType} list={Object.values(TOKEN_TYPE)} onClick={changeTokenType} />
        ) : isSearchOpen ? (
          <div ref={searchRef}>
            <SearchInput
              width={200}
              height={40}
              value={keyword}
              onChange={search}
              className="tokens-search"
              placeholder={t("Main:search")}
            />
          </div>
        ) : (
          <div className="mobile-controls">
            <ShowUnverifiedTokensSwitch checked={showUnverifiedTokens} onChange={toggleShowUnverifiedTokens} />
            <button
              type="button"
              className="icon-wrap"
              aria-label={t("Main:search")}
              onClick={() => setIsSearchOpen(true)}
            >
              <IconSearch className="search-icon" />
            </button>
          </div>
        )}
      </TokenTitleWrapper>
      {breakpoint !== DEVICE_TYPE.MOBILE ? (
        <div className="right-section">
          <ShowUnverifiedTokensSwitch checked={showUnverifiedTokens} onChange={toggleShowUnverifiedTokens} />
          <SearchInput
            width={300}
            value={keyword}
            onChange={search}
            className="tokens-search"
            placeholder={t("Main:search")}
          />
        </div>
      ) : (
        <SelectTab
          selectType={tokenType}
          list={Object.values(TOKEN_TYPE)}
          onClick={changeTokenType}
          buttonClassName="select-tab-token"
        />
      )}
    </TokenListHeaderwrapper>
  );
};

export default TokenListHeader;
