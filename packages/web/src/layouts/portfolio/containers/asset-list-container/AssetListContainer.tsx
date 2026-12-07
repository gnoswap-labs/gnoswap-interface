import BigNumber from "bignumber.js";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ValuesType } from "utility-types";
import { useAtom } from "jotai";

import { GNOT_TOKEN, GNOT_TOKEN_DEFAULT, GNS_TOKEN, WUGNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import AssetReceiveModal from "@components/wallet/asset-receive-modal/AssetReceiveModal";
import useClickOutside from "@hooks/common/use-click-outside";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useLoading } from "@hooks/common/use-loading";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TokenModel } from "@models/token/token-model";
import { useGetAvgBlockTime } from "@query/address";
import { useGetTokens } from "@query/token";
import { TokenState } from "@states/index";
import { checkGnotPath } from "@utils/common";
import { formatPoolPairAmount, formatPrice } from "@utils/new-number-utils";
import { makeRawTokenAmount } from "@utils/token-utils";
import { keepVerified } from "@utils/token-verification-filter";
import { isEmptyObject } from "@utils/validation-utils";

import useSendAsset from "@hooks/wallet/data/useSendAsset";
import { ASSET_FILTER_TYPE } from "../../components/asset-list/asset-list-header/AssetListHeader";
import { ASSET_HEAD, AssetSortOption, type Asset } from "../../components/asset-list/asset-list-table/AssetListTable";
import AssetList from "../../components/asset-list/AssetList";
import AssetSendModal from "../../components/asset-send-modal/AssetSendModal";

export const ASSET_TYPE = {
  NATIVE: "native",
  GRC20: "GRC20",
} as const;

export type ASSET_TYPE = ValuesType<typeof ASSET_TYPE>;

function filterType(asset: Asset, type: ASSET_FILTER_TYPE) {
  if (type === "All") return true;
  return asset.type.toUpperCase() === type.toUpperCase();
}

function filterKeyword(asset: Asset, keyword: string) {
  const searchKeyword = keyword.trim().toLowerCase();
  if (searchKeyword === "") return true;
  return asset.name.toLowerCase().includes(searchKeyword) || asset.symbol.toLowerCase().includes(searchKeyword);
}
const MIN_USD_BALANCE_DISPLAY = 0.01;

const calculateUsdBalance = (displayAmount: string | null | undefined, usdPrice: string | null | undefined) => {
  if (displayAmount == null) return null;

  const amount = BigNumber(displayAmount);
  if (!amount.isFinite()) return null;
  if (amount.isZero()) return amount;
  if (!usdPrice) return null;

  const price = BigNumber(usdPrice);
  return price.isFinite() ? amount.multipliedBy(price) : null;
};

const formatUsdBalance = (value: BigNumber | null) =>
  value === null ? "-" : formatPrice(value, { isKMB: false, minLimit: MIN_USD_BALANCE_DISPLAY });

const DEPOSIT_INFO: TokenModel = {
  chainId: "dev",
  createdAt: "2023-10-10T08:48:46+09:00",
  name: "ATOM",
  address: "g1sqaft388ruvsseu97r04w4rr4szxkh4nn6xpax",
  path: "gno.land/r/gns",
  decimals: 4,
  symbol: "ATOM",
  displaySymbol: "ATOM",
  logoURI: "/atom.svg",
  type: "GRC20",
  priceID: "gno.land/r/gns",
};

interface SortedProps extends TokenModel {
  balance: string;
  price: string;
  tokenPrice: number;
  sortAmount: string;
  sortPrice: string;
  transfersDisabled?: boolean;
}

const AssetListContainer: React.FC = () => {
  const router = useCustomRouter();
  const { connected, account, availNetwork, isSwitchNetwork } = useWallet();

  const [address] = useState("");
  const [assetType, setAssetType] = useState<ASSET_FILTER_TYPE>(ASSET_FILTER_TYPE.ALL);
  const [showUnverifiedTokens, setShowUnverifiedTokens] = useAtom(TokenState.showUnverifiedTokens);
  const [keyword, setKeyword] = useState("");
  const [extended, setExtened] = useState(true);
  const [hasLoader] = useState(false);
  const [sortOption, setTokenSortOption] = useState<AssetSortOption>({
    key: ASSET_HEAD.BALANCE,
    direction: "desc",
  });
  const { breakpoint } = useWindowSize();
  const [searchIcon, setSearchIcon] = useState(false);
  const [componentRef, isClickOutside, setIsInside] = useClickOutside();
  const [isShowDepositModal, setIsShowDepositModal] = useState(false);
  const [isShowWithdrawModal, setIsShowWithDrawModal] = useState(false);
  const [depositInfo, setDepositInfo] = useState<TokenModel>(DEPOSIT_INFO);
  const [withdrawInfo, setWithDrawInfo] = useState<TokenModel>(DEPOSIT_INFO);
  const { isLoadingTokens } = useLoading();
  const { data: blockTimeData } = useGetAvgBlockTime();
  const { data: { tokens = [] } = {} } = useGetTokens(showUnverifiedTokens);

  const [sendAssetAmount, setSendAssetAmount] = useState("");

  const changeTokenDeposit = useCallback((token: TokenModel) => {
    setDepositInfo(token);
    setIsShowDepositModal(true);
  }, []);

  const changeTokenWithdraw = useCallback((token: TokenModel) => {
    setWithDrawInfo(token);
    setIsShowWithDrawModal(true);
  }, []);

  const onTogleSearch = () => {
    setSearchIcon(prev => !prev);
    setIsInside(true);
  };

  useEffect(() => {
    if (!keyword) {
      if (isClickOutside) {
        setSearchIcon(false);
      }
    }
  }, [isClickOutside, keyword]);

  const {
    displayBalanceStringMap,
    balances,
    tokenPrices,
    rawGrc20Balances,
    isLoadingGrc20Balances,
    hasBalanceData,
    hasTokenPriceData,
    isFetched,
    updateBalances,
  } = useTokenData(showUnverifiedTokens);

  useEffect(() => {
    const interval = setInterval(() => {
      updateBalances();
    }, 60000);
    return () => clearInterval(interval);
  }, [tokens]);

  const fixedTokens: SortedProps[] = useMemo(() => {
    let gnot = GNOT_TOKEN_DEFAULT as TokenModel;
    let wugnot = WUGNOT_TOKEN as TokenModel;
    let gns = GNS_TOKEN as TokenModel;
    let foundCount = 0;

    for (let index = 0; index < tokens.length; index++) {
      if (foundCount === 3) {
        break;
      }

      if (tokens[index].path === GNOT_TOKEN.path) {
        foundCount++;
        gnot = tokens[index];
      }
      if (tokens[index].path === GNS_TOKEN.path) {
        foundCount++;
        gns = tokens[index];
      }
      if (tokens[index].path === WUGNOT_TOKEN.path) {
        foundCount++;
        wugnot = tokens[index];
      }
    }
    const displayAmount =
      connected && account?.address && availNetwork && !isSwitchNetwork && !isLoadingGrc20Balances &&
      rawGrc20Balances !== undefined
        ? BigNumber(rawGrc20Balances.find(balance => balance.path === XGNS_TOKEN.path)?.amount ?? "0")
            .shiftedBy(-XGNS_TOKEN.decimals)
            .toFixed()
        : null;
    const gnsPrice = tokenPrices[GNS_TOKEN.path]?.pricesBefore?.latestPrice;
    const usdValue =
      displayAmount === null
        ? null
        : BigNumber(displayAmount).isZero()
          ? BigNumber(0)
          : hasTokenPriceData && gnsPrice != null && BigNumber(gnsPrice).isFinite() && BigNumber(gnsPrice).isGreaterThanOrEqualTo(0)
            ? BigNumber(displayAmount).multipliedBy(gnsPrice)
            : null;
    const receipt: SortedProps = {
      ...XGNS_TOKEN,
      isVerified: true,
      transfersDisabled: true,
      balance:
        displayAmount === null
          ? "-"
          : formatPoolPairAmount(displayAmount, {
              decimals: XGNS_TOKEN.decimals,
              isKMB: false,
              minLimit: null,
              hasMinLimit: false,
            }),
      price: formatUsdBalance(usdValue),
      tokenPrice: 0,
      sortAmount: displayAmount ?? "-1",
      sortPrice: usdValue?.toString() ?? "-1",
    };

    return keepVerified(
      [gnot, wugnot, gns].map(item => {
        const tokenPrice = balances[item.priceID];
        const displayAmount = displayBalanceStringMap[item.priceID];
        const usdPrice = tokenPrices[checkGnotPath(item.path)]?.usd;
        const usdValue =
          connected && !isSwitchNetwork && hasBalanceData && hasTokenPriceData
            ? calculateUsdBalance(displayAmount ?? (tokenPrice === 0 ? "0" : null), usdPrice)
            : null;
        const price = formatUsdBalance(usdValue);

        const balance = (() => {
          if (isSwitchNetwork || !hasBalanceData || displayAmount == null) return "-";

          return formatPoolPairAmount(displayAmount, {
            decimals: item.decimals,
            isKMB: false,
          });
        })();

        return {
          ...item,
          price,
          balance,
          tokenPrice: tokenPrice || 0,
          sortAmount: balance === "-" ? "-1" : (displayAmount ?? "-1"),
          sortPrice: usdValue?.toString() ?? "-1",
        };
      }),
      showUnverifiedTokens,
    )
      .concat(receipt)
      .filter(asset => filterKeyword(asset, keyword))
      .filter(asset => filterType(asset, assetType));
  }, [
    balances,
    account?.address,
    availNetwork,
    rawGrc20Balances,
    isLoadingGrc20Balances,
    hasBalanceData,
    hasTokenPriceData,
    displayBalanceStringMap,
    isSwitchNetwork,
    tokenPrices,
    tokens,
    keyword,
    assetType,
    connected,
    showUnverifiedTokens,
  ]);

  const filteredTokens = useMemo(() => {
    const COLLAPSED_LENGTH = 15;
    let mappedTokens: SortedProps[] = tokens
      .filter(
        item =>
          item.path !== GNOT_TOKEN.path &&
          item.path !== GNS_TOKEN.path &&
          item.path !== WUGNOT_TOKEN.path &&
          item.path !== XGNS_TOKEN.path,
      )
      .map(item => {
        const tokenPrice = balances[item.priceID];
        const displayAmount = displayBalanceStringMap[item.priceID];
        const usdPrice = tokenPrices[checkGnotPath(item.path)]?.usd;
        const usdValue =
          connected && !isSwitchNetwork && hasBalanceData && hasTokenPriceData
            ? calculateUsdBalance(displayAmount ?? (tokenPrice === 0 ? "0" : null), usdPrice)
            : null;
        const price = formatUsdBalance(usdValue);

        const balance = (() => {
          if (isSwitchNetwork || !hasBalanceData || displayAmount == null) return "-";

          return formatPoolPairAmount(displayAmount, {
            decimals: item.decimals,
            isKMB: false,
          });
        })();

        return {
          ...item,
          price: price,
          balance: balance,
          tokenPrice: tokenPrice || 0,
          sortAmount: balance === "-" ? "-1" : (displayAmount ?? "-1"),
          sortPrice: usdValue?.toString() ?? "-1",
        };
      });

    if (sortOption?.key === ASSET_HEAD.ASSET) {
      mappedTokens = mappedTokens.sort((x, y) => {
        return sortOption?.direction === "asc" ? x.name.localeCompare(y.name) : y.name.localeCompare(x.name);
      });
    }
    if (sortOption?.key === ASSET_HEAD.CHAIN) {
      mappedTokens = mappedTokens.sort((x, y) => {
        return sortOption?.direction === "asc" ? x.type.localeCompare(y.type) : y.type.localeCompare(x.type);
      });
    }

    if (sortOption?.key === ASSET_HEAD.AMOUNT) {
      mappedTokens = mappedTokens.sort((x, y) =>
        sortOption?.direction === "desc"
          ? (BigNumber(y.sortAmount).comparedTo(x.sortAmount) ?? 0)
          : (BigNumber(x.sortAmount).comparedTo(y.sortAmount) ?? 0),
      );
    }

    if (sortOption?.key === ASSET_HEAD.BALANCE) {
      mappedTokens = mappedTokens.sort((x, y) =>
        sortOption?.direction === "desc"
          ? (BigNumber(y.sortPrice).comparedTo(x.sortPrice) ?? 0)
          : (BigNumber(x.sortPrice).comparedTo(y.sortPrice) ?? 0),
      );
    }

    mappedTokens = mappedTokens
      .filter(asset => filterType(asset, assetType))
      .filter(asset => filterKeyword(asset, keyword));

    const resultFilteredAssets = extended
      ? mappedTokens
      : mappedTokens.slice(0, Math.min(mappedTokens.length, COLLAPSED_LENGTH));

    return resultFilteredAssets;
  }, [
    tokens,
    sortOption?.key,
    sortOption?.direction,
    extended,
    balances,
    hasBalanceData,
    hasTokenPriceData,
    tokenPrices,
    displayBalanceStringMap,
    assetType,
    keyword,
    isSwitchNetwork,
    connected,
  ]);

  const changeAssetType = useCallback((newType: string) => {
    switch (newType) {
      case ASSET_FILTER_TYPE.ALL:
        setAssetType(ASSET_FILTER_TYPE.ALL);
        break;
      case ASSET_FILTER_TYPE.GRC20:
        setAssetType(ASSET_FILTER_TYPE.GRC20);
        break;
      default:
        setAssetType(ASSET_FILTER_TYPE.ALL);
    }
  }, []);

  const toggleShowUnverifiedTokens = useCallback(() => {
    setShowUnverifiedTokens(prev => !prev);
  }, [setShowUnverifiedTokens]);

  const toggleExtended = useCallback(() => {
    setExtened(!extended);
  }, [extended]);

  const search = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
  }, []);

  const deposit = useCallback(
    (asset: Asset) => {
      if (!connected) return;
      setIsShowDepositModal(true);
      setDepositInfo(asset);
      if (!address) return;
    },
    [address, connected],
  );

  const withdraw = useCallback(
    (asset: Asset) => {
      if (!connected) return;
      setIsShowWithDrawModal(true);
      setWithDrawInfo(asset);
      if (!address) return;
    },
    [address, connected],
  );

  const sort = useCallback(
    (item: ASSET_HEAD) => {
      const key = item;
      const direction = sortOption?.key !== item ? "desc" : sortOption.direction === "asc" ? "desc" : "asc";

      setTokenSortOption({
        key,
        direction,
      });
    },
    [sortOption],
  );

  const isSortOption = useCallback((head: ASSET_HEAD) => {
    const disableItems: ASSET_HEAD[] = [ASSET_HEAD.SEND, ASSET_HEAD.RECEIVE];
    return !disableItems.includes(head);
  }, []);

  const closeDeposit = () => {
    setIsShowDepositModal(false);
  };

  const closeWithdraw = () => {
    setIsShowWithDrawModal(false);
    setSendAssetAmount("");
  };

  const callbackDeposit = (value: boolean) => {
    setIsShowDepositModal(value);
  };

  const callbackWithdraw = (value: boolean) => {
    setIsShowWithDrawModal(value);
  };

  usePreventScroll(isShowDepositModal || isShowWithdrawModal);

  const { isConfirm, setIsConfirm, onSubmit: handleSubmit } = useSendAsset();

  const moveTokenPage = useCallback((tokenPath: string) => {
    router.movePageWithTokenPath("TOKEN", tokenPath);
  }, []);

  const onSubmit = (amount: string, address: string) => {
    if (!withdrawInfo || !account?.address) return;
    handleSubmit(
      {
        fromAddress: account.address,
        toAddress: address,
        token: withdrawInfo,
        tokenAmount: makeRawTokenAmount(withdrawInfo, amount) || "0",
      },
      withdrawInfo.type,
    );
    closeWithdraw();
  };

  return (
    <>
      <AssetList
        assets={[...fixedTokens, ...filteredTokens]}
        isFetched={isFetched && !isLoadingTokens && !(isEmptyObject(balances) && account?.address)}
        assetType={assetType}
        showUnverifiedTokens={showUnverifiedTokens}
        keyword={keyword}
        extended={extended}
        hasLoader={hasLoader}
        changeAssetType={changeAssetType}
        search={search}
        toggleShowUnverifiedTokens={toggleShowUnverifiedTokens}
        toggleExtended={toggleExtended}
        deposit={deposit}
        withdraw={withdraw}
        sortOption={sortOption}
        sort={sort}
        moveTokenPage={moveTokenPage}
        isSortOption={isSortOption}
        breakpoint={breakpoint}
        searchIcon={searchIcon}
        onTogleSearch={onTogleSearch}
        searchRef={componentRef}
      />
      {isShowDepositModal && (
        <AssetReceiveModal
          breakpoint={breakpoint}
          close={closeDeposit}
          depositInfo={depositInfo}
          avgBlockTime={blockTimeData?.AvgBlockTime || 2.2}
          changeToken={changeTokenDeposit}
          callback={callbackDeposit}
        />
      )}
      {isShowWithdrawModal && (
        <AssetSendModal
          amount={sendAssetAmount}
          setAmount={setSendAssetAmount}
          breakpoint={breakpoint}
          close={closeWithdraw}
          withdrawInfo={withdrawInfo}
          avgBlockTime={blockTimeData?.AvgBlockTime || 2.2}
          connected={connected}
          changeToken={changeTokenWithdraw}
          callback={callbackWithdraw}
          setIsConfirm={() => setIsConfirm(true)}
          isConfirm={isConfirm}
          handleSubmit={onSubmit}
        />
      )}
    </>
  );
};

export default AssetListContainer;
