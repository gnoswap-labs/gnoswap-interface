import BigNumber from "bignumber.js";
import Link from "next/link";
import React, { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { GNOT_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import IconStrokeArrowRight from "@components/common/icons/IconStrokeArrowRight";
import AssetReceiveModal from "@components/wallet/asset-receive-modal/AssetReceiveModal";
import { GNS_TOKEN_PATH, WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useWindowSize } from "@hooks/common/use-window-size";
import { usePortfolioClaim } from "@hooks/portfolio/data/use-portfolio-claim";
import { usePortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { isTokenTradable, TokenModel } from "@models/token/token-model";
import { useGetAvgBlockTime } from "@query/address";
import { useGetPortfolioRewards } from "@query/portfolio";
import { useGetPositionSummary } from "@query/positions";
import { useGetAllTokenPrices } from "@query/token";
import { formatOtherPrice } from "@utils/new-number-utils";
import { makeRawTokenAmount } from "@utils/token-utils";
import { isEmptyObject } from "@utils/validation-utils";

import useSendAsset from "@hooks/wallet/data/useSendAsset";
import { BalanceDetailInfo } from "@layouts/portfolio/components/wallet-balance/wallet-balance-detail/WalletBalanceDetail";
import { BalanceSummaryInfo } from "@layouts/portfolio/components/wallet-balance/wallet-balance-summary/wallet-balance-summary-info/WalletBalanceSummaryInfo";
import { LinkButton } from "../../PortfolioLayout.styles";
import AssetSendModal from "../../components/asset-send-modal/AssetSendModal";
import WalletBalance from "../../components/wallet-balance/WalletBalance";
import { getXgnsValue } from "../../xgns-valuation";

const WalletBalanceContainer: React.FC = () => {
  const { t } = useTranslation();
  const { connected, isSwitchNetwork, loadingConnect, account, walletType, currentChainId } = useWallet();
  const [address] = useState("");
  const { breakpoint } = useWindowSize();
  const [isShowDepositModal, setIsShowDepositModal] = useState(false);
  const [isShowWithdrawModal, setIsShowWithDrawModal] = useState(false);
  const [depositInfo, setDepositInfo] = useState<TokenModel>();
  const [withdrawInfo, setWithDrawInfo] = useState<TokenModel>();
  const [sendAssetAmount, setSendAssetAmount] = useState("");

  const { data: blockTimeData } = useGetAvgBlockTime();
  const {
    walletBalances: balancesPrice,
    rawGrc20Balances,
    isLoadingGrc20Balances,
    loadingBalance,
    isLoadingBalanceData,
    hasBalanceData,
    hasTokenPriceData,
    tokens,
  } = useTokenData(true);

  const {
    data: portfolioRewards,
    isLoading: loadingPortfolioRewards,
    isFetching: fetchingPortfolioRewards,
    isSuccess: portfolioRewardsSucceeded,
  } = useGetPortfolioRewards();
  const {
    data: positionSummary,
    isLoading: loadingPositionSummary,
    isSuccess: positionSummarySucceeded,
  } = useGetPositionSummary();
  const isPositionDataAvailable = !!positionSummary;
  const showFirstPositionLink =
    connected &&
    !isSwitchNetwork &&
    positionSummarySucceeded &&
    positionSummary?.stakedCount === 0 &&
    positionSummary.unstakedCount === 0;

  const isLoadingPosition = connected && !positionSummary && loadingPositionSummary;
  const isLoadingRewards = connected && !portfolioRewards && loadingPortfolioRewards;

  const portfolioClaim = usePortfolioClaim();
  const confirmedEmptyRewards =
    connected &&
    !isSwitchNetwork &&
    !!account?.address &&
    portfolioRewardsSucceeded &&
    !fetchingPortfolioRewards &&
    !!portfolioRewards &&
    portfolioRewards.claimTargets.length === 0;
  const claimControls = usePortfolioRewardClaimControls(
    `${currentChainId}:${account?.address ?? ""}`,
    portfolioClaim,
    confirmedEmptyRewards,
  );
  const { claimAll } = claimControls;

  // Refetch functions
  const { data: tokenPrices = {}, isLoading: isLoadingTokenPrices } = useGetAllTokenPrices();

  const changeTokenDeposit = useCallback((token?: TokenModel) => {
    setDepositInfo(token);
    setIsShowDepositModal(true);
  }, []);

  const changeTokenWithdraw = useCallback((token: TokenModel) => {
    setWithDrawInfo(token);
  }, []);

  const deposit = useCallback(() => {
    if (!connected) return;
    changeTokenDeposit(undefined);
    if (!address) return;
  }, [connected, address, changeTokenDeposit]);

  const withdraw = useCallback(() => {
    if (!connected) return;
    setIsShowWithDrawModal(true);
    if (!address) return;
  }, [connected, address]);

  const claimAllRewards = useCallback(() => {
    if (!portfolioRewardsSucceeded || !portfolioRewards) return;
    const { claimable, claimTargets } = portfolioRewards;
    claimAll(claimTargets, claimable.usdCoverage === "COMPLETE" ? claimable.usdValue : null);
  }, [portfolioRewardsSucceeded, portfolioRewards, claimAll]);

  const { displayAmount: stakedXgnsAmount, usdValue: stakedGnsBalance } = getXgnsValue(
    rawGrc20Balances,
    hasTokenPriceData ? tokenPrices : undefined,
  );
  const isLoadingGns =
    connected &&
    ((stakedXgnsAmount === undefined && isLoadingGrc20Balances) ||
      (stakedXgnsAmount !== undefined && stakedGnsBalance === null && isLoadingTokenPrices));

  const hasAvailableBalance =
    hasBalanceData &&
    hasTokenPriceData &&
    !isEmptyObject(balancesPrice) &&
    Object.entries(balancesPrice).every(([key, value]) => {
      if (key === XGNS_TOKEN.path) return true;
      const path = key === "ugnot" ? WRAPPED_GNOT_PATH : key;
      return value != null && (BigNumber(value).isZero() || tokenPrices[path]?.pricesBefore?.latestPrice != null);
    });

  const isLoadingAvailableBalance =
    !hasAvailableBalance &&
    (loadingConnect === "loading" ||
      isLoadingTokenPrices ||
      (!!account?.address && (loadingBalance || isLoadingBalanceData)));
  const loadingTotalBalance =
    isLoadingPosition ||
    isLoadingGns ||
    isLoadingAvailableBalance ||
    (loadingConnect === "loading" && !isPositionDataAvailable);

  const availableBalance = useMemo(() => {
    return Object.entries(balancesPrice).reduce((acc, [key, value]) => {
      // Governance principal is valued separately; its xGNS receipt is not another asset.
      if (key === XGNS_TOKEN.path) return acc;
      const path = key === "ugnot" ? WRAPPED_GNOT_PATH : key;
      const token = tokens.find(token => token.priceID === key || token.path === key || token.path === path);
      const decimals = token?.decimals ?? GNOT_TOKEN.decimals;
      return acc.plus(
        BigNumber(value || 0)
          .multipliedBy(tokenPrices?.[path]?.pricesBefore?.latestPrice || 0)
          .shiftedBy(-decimals),
      );
    }, BigNumber(0));
  }, [balancesPrice, tokenPrices, tokens]);

  const stakedBalance =
    positionSummary && stakedGnsBalance !== null
      ? BigNumber(positionSummary.stakedUsd).plus(stakedGnsBalance)
      : undefined;
  const unStakedBalance = positionSummary?.unstakedUsd;

  // Show the principal while the claimable USD total is unavailable.
  const claimableUsd = portfolioRewardsSucceeded ? (portfolioRewards?.claimable.usdValue ?? null) : null;

  const sumTotalBalance = useMemo(() => {
    if (stakedBalance === undefined || unStakedBalance === undefined) {
      return "-";
    }
    return formatOtherPrice(availableBalance.plus(unStakedBalance).plus(stakedBalance).plus(claimableUsd ?? 0), {
      isKMB: false,
    });
  }, [availableBalance, unStakedBalance, stakedBalance, claimableUsd]);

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

  const onSubmit = (amount: string, address: string) => {
    if (!withdrawInfo || !isTokenTradable(withdrawInfo) || !account?.address) return;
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

  const balanceSummaryInfo: BalanceSummaryInfo = React.useMemo(() => {
    if (!connected || isSwitchNetwork) {
      return {
        amount: "-",
        changeRate: "-",
        loading: false,
      };
    }

    return {
      amount: hasAvailableBalance && isPositionDataAvailable ? sumTotalBalance : "-",
      changeRate: "0.0%",
      loading: loadingTotalBalance,
    };
  }, [connected, isSwitchNetwork, sumTotalBalance, loadingTotalBalance, hasAvailableBalance, isPositionDataAvailable]);

  const balanceDetailInfo: BalanceDetailInfo = React.useMemo(() => {
    if (!connected || isSwitchNetwork) {
      return {
        availableBalance: "-",
        claimableRewards: "-",
        stakedBalance: "-",
        stakedGns: "-",
        unstakedLP: "-",
        loadingBalance: false,
        loadingPositions: false,
        loadingRewards: false,
        totalClaimedRewards: "-",
      };
    }
    return {
      availableBalance: hasAvailableBalance ? availableBalance.toFixed() : "-",
      claimableRewards: claimableUsd ?? "-",
      stakedBalance: stakedBalance?.toFixed() ?? "-",
      stakedGns: stakedGnsBalance?.toFixed() ?? "-",
      stakedXgnsAmount,
      unstakedLP: isPositionDataAvailable ? `${unStakedBalance}` : "-",
      loadingBalance: isLoadingAvailableBalance,
      loadingPositions: isLoadingPosition || isLoadingGns,
      loadingRewards: isLoadingRewards,
      totalClaimedRewards: portfolioRewardsSucceeded ? (portfolioRewards?.claimed.usdValue ?? "-") : "-",
    };
  }, [
    connected,
    isSwitchNetwork,
    availableBalance,
    claimableUsd,
    stakedBalance,
    stakedGnsBalance,
    stakedXgnsAmount,
    unStakedBalance,
    isLoadingAvailableBalance,
    isLoadingPosition,
    isLoadingGns,
    isLoadingRewards,
    hasAvailableBalance,
    isPositionDataAvailable,
    portfolioRewards,
    portfolioRewardsSucceeded,
  ]);

  return (
    <>
      <WalletBalance
        connected={connected}
        balanceSummaryInfo={balanceSummaryInfo}
        balanceDetailInfo={balanceDetailInfo}
        deposit={deposit}
        withdraw={withdraw}
        claimAll={claimAllRewards}
        claimControls={claimControls}
        breakpoint={breakpoint}
        isSwitchNetwork={isSwitchNetwork}
        portfolioRewards={portfolioRewards ?? null}
        positionSummary={positionSummary ?? null}
        tokens={tokens}
        tokenPrices={tokenPrices}
        walletType={walletType}
      />
      {showFirstPositionLink && (
        <LinkButton>
          <span>{t("Wallet:gotoEarnAdd")}</span>
          <Link href={`/earn/add?tokenA=${GNOT_TOKEN.path}&tokenB=${GNS_TOKEN_PATH}&fee_tier=3000`}>
            {t("common:clickHere")} <IconStrokeArrowRight className="link-icon" />
          </Link>
        </LinkButton>
      )}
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

export default WalletBalanceContainer;
