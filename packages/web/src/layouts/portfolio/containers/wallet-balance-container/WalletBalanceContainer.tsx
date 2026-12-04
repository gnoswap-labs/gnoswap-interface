import BigNumber from "bignumber.js";
import React, { useCallback, useMemo, useState } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { GNOT_TOKEN, GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import AssetReceiveModal from "@components/wallet/asset-receive-modal/AssetReceiveModal";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { useAddress } from "@hooks/common/use-address";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useWindowSize } from "@hooks/common/use-window-size";
import { usePosition } from "@hooks/pool/data/use-position";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TokenModel } from "@models/token/token-model";
import { useGetAvgBlockTime } from "@query/address";
import { useGetPositionRewards, useGetPositionSummary } from "@query/positions";
import { useGetMyDelegation } from "@query/governance/use-get-my-delegation";
import { QUERY_KEY } from "@query/query-keys";
import { useGetAllTokenPrices } from "@query/token";
import { DexEvent } from "@repositories/common";
import { delay } from "@utils/common";
import { formatOtherPrice } from "@utils/new-number-utils";
import { toUnitFormat } from "@utils/number-utils";
import { makeRawTokenAmount } from "@utils/token-utils";
import { isEmptyObject } from "@utils/validation-utils";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import useSendAsset from "@hooks/wallet/data/useSendAsset";
import { BalanceDetailInfo } from "@layouts/portfolio/components/wallet-balance/wallet-balance-detail/WalletBalanceDetail";
import { BalanceSummaryInfo } from "@layouts/portfolio/components/wallet-balance/wallet-balance-summary/wallet-balance-summary-info/WalletBalanceSummaryInfo";
import AssetSendModal from "../../components/asset-send-modal/AssetSendModal";
import WalletBalance from "../../components/wallet-balance/WalletBalance";

const WalletBalanceContainer: React.FC = () => {
  const { connected, isSwitchNetwork, loadingConnect, account, walletType, currentChainId } = useWallet();
  const { address: userAddress = "" } = useAddress();
  const [address] = useState("");
  const { breakpoint } = useWindowSize();
  const [isShowDepositModal, setIsShowDepositModal] = useState(false);
  const [isShowWithdrawModal, setIsShowWithDrawModal] = useState(false);
  const [depositInfo, setDepositInfo] = useState<TokenModel>();
  const [withdrawInfo, setWithDrawInfo] = useState<TokenModel>();
  const [loadngTransactionClaim, setLoadingTransactionClaim] = useState(false);
  const [sendAssetAmount, setSendAssetAmount] = useState("");

  const { data: blockTimeData } = useGetAvgBlockTime();
  const {
    walletBalances: balancesPrice,
    loadingBalance,
    isLoadingBalanceData,
    hasBalanceData,
    hasTokenPriceData,
    updateBalances,
    tokens,
  } = useTokenData(true);

  const { data: positionRewards, isLoading: loadingPositionRewards } = useGetPositionRewards();
  const { data: positionSummary, isLoading: loadingPositionSummary } = useGetPositionSummary();
  const isPositionDataAvailable = !!positionSummary;
  const { data: delegation, isLoading: loadingDelegation } = useGetMyDelegation(
    { address: userAddress },
    { enabled: connected && !isSwitchNetwork && !!userAddress },
  );

  const { invalidateQueryKey } = useInvalidateQueries();

  const handleRefreshData = useCallback(async () => {
    invalidateQueryKey("WalletBalance, ClaimAll", [
      [QUERY_KEY.tokenBalancesByAddress, userAddress],
      [QUERY_KEY.positions, currentChainId, userAddress],
      [QUERY_KEY.positionRewards, currentChainId, userAddress],
      [QUERY_KEY.positionSummary, currentChainId, userAddress],
      [QUERY_KEY.governanceMyDelegation, currentChainId, userAddress],
    ]);
  }, [invalidateQueryKey, currentChainId, userAddress]);

  const isLoadingPosition = connected && !positionSummary && loadingPositionSummary;
  const isLoadingRewards = connected && !positionRewards && loadingPositionRewards;

  const { claimAll } = usePosition([]);
  const { broadcastSuccess, broadcastError, broadcastRejected, broadcastLoading } = useBroadcastHandler();
  const { enqueueEvent } = useTransactionEventStore();

  // Refetch functions
  const { openModal } = useTransactionConfirmModal();
  const { data: tokenPrices = {}, isLoading: isLoadingTokenPrices } = useGetAllTokenPrices();

  const { getMessage } = useMessage();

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

  const claimAllInput = useMemo(() => {
    if (!positionRewards) {
      return {
        swapFeeTokenPaths: [],
        hasGnotStakingReward: false,
        positionsWithSwapFee: [],
        positionsWithStakingReward: [],
      };
    }

    const swapFeeTokenPaths = positionRewards.claimable.swapFee.map(item => item.tokenPath);
    const hasGnotStakingReward = [
      ...positionRewards.claimable.internalReward,
      ...positionRewards.claimable.externalReward,
    ].some(item => item.tokenPath === WRAPPED_GNOT_PATH);

    return {
      swapFeeTokenPaths,
      hasGnotStakingReward,
      positionsWithSwapFee: positionRewards.positionsWithSwapFee,
      positionsWithStakingReward: positionRewards.positionsWithStakingReward,
    };
  }, [positionRewards]);

  const claimAllReward = useCallback(() => {
    const amount = Number(positionRewards?.totalUsd.claimable.total ?? "0");

    const messageData = {
      tokenAAmount: toUnitFormat(amount, true, false),
    };

    broadcastLoading(getMessage(DexEvent.CLAIM_FEE, "pending", messageData));

    setLoadingTransactionClaim(true);
    claimAll({ input: claimAllInput }).then(response => {
      if (response) {
        if (response?.code === 0 || response?.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
          enqueueEvent({
            txHash: response?.data?.hash,
            action: DexEvent.CLAIM_FEE,
            checkWugnotTransfer: true,
            formatData: () => messageData,
            onUpdate: async () => {
              updateBalances();
            },
            onEmit: async () => {
              await delay(1000);
              handleRefreshData();
            },
            onSuccess: handleRefreshData,
          });
        }
        if (response?.code === 0) {
          openModal();
          broadcastSuccess(getMessage(DexEvent.CLAIM_FEE, "success", messageData, response?.data?.hash));
          setLoadingTransactionClaim(false);
        } else if (
          response?.code === ERROR_VALUE.TRANSACTION_REJECTED.status // 4000
        ) {
          broadcastRejected(getMessage(DexEvent.CLAIM_FEE, "error", messageData), () => {});
          setLoadingTransactionClaim(false);
          openModal();
        } else {
          openModal();
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
          setLoadingTransactionClaim(false);
        }
      }
    });
  }, [claimAll, setLoadingTransactionClaim, claimAllInput, positionRewards, openModal]);

  const delegatedAmount = delegation?.delegatedAmount;
  const gnsPrice = tokenPrices[GNS_TOKEN.path]?.pricesBefore?.latestPrice;
  const stakedGnsBalance =
    delegatedAmount === undefined || (!BigNumber(delegatedAmount).isZero() && gnsPrice == null)
      ? undefined
      : BigNumber(delegatedAmount)
          .shiftedBy(-GNS_TOKEN.decimals)
          .multipliedBy(gnsPrice ?? 0);
  const isLoadingGns =
    connected && ((!delegation && loadingDelegation) || (stakedGnsBalance === undefined && isLoadingTokenPrices));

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
    isLoadingRewards ||
    isLoadingGns ||
    isLoadingAvailableBalance ||
    (loadingConnect === "loading" && (!isPositionDataAvailable || !positionRewards));

  const availableBalance = useMemo(() => {
    return Object.entries(balancesPrice).reduce((acc, [key, value]) => {
      // Governance principal is valued separately; its xGNS receipt is not another asset.
      if (key === XGNS_TOKEN.path) return acc;
      const path = key === "ugnot" ? WRAPPED_GNOT_PATH : key;
      const token = tokens.find(token => token.priceID === key || token.path === key || token.path === path);
      const decimals = token?.decimals ?? GNOT_TOKEN.decimals;
      const balance =
        BigNumber(value || 0)
          .multipliedBy(tokenPrices?.[path]?.pricesBefore?.latestPrice || 0)
          .shiftedBy(-decimals)
          .toNumber() || 0;
      return BigNumber(acc).plus(balance).toNumber();
    }, 0);
  }, [balancesPrice, tokenPrices, tokens]);

  const availableBalanceStr = useMemo(() => {
    return availableBalance;
  }, [availableBalance]);

  const stakedBalance =
    positionSummary && stakedGnsBalance !== undefined
      ? BigNumber(positionSummary.stakedUsd).plus(stakedGnsBalance)
      : undefined;
  const unStakedBalance = positionSummary?.unstakedUsd;

  const claimableRewards = Number(positionRewards?.totalUsd.claimable.total ?? "0");
  const totalClaimedRewards = Number(positionRewards?.totalUsd.claimed.total ?? "0");

  const sumTotalBalance = useMemo(() => {
    if (stakedBalance === undefined || unStakedBalance === undefined || !positionRewards) {
      return "-";
    }
    return formatOtherPrice(
      BigNumber(availableBalance).plus(unStakedBalance).plus(stakedBalance).plus(claimableRewards),
      { isKMB: false },
    );
  }, [availableBalance, unStakedBalance, stakedBalance, claimableRewards, positionRewards]);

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

  const balanceSummaryInfo: BalanceSummaryInfo = React.useMemo(() => {
    if (!connected || isSwitchNetwork) {
      return {
        amount: "-",
        changeRate: "-",
        loading: false,
      };
    }

    return {
      amount: hasAvailableBalance && isPositionDataAvailable && positionRewards ? sumTotalBalance : "-",
      changeRate: "0.0%",
      loading: loadingTotalBalance,
    };
  }, [
    connected,
    isSwitchNetwork,
    sumTotalBalance,
    loadingTotalBalance,
    hasAvailableBalance,
    isPositionDataAvailable,
    positionRewards,
  ]);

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
      availableBalance: hasAvailableBalance ? `${availableBalanceStr}` : "-",
      claimableRewards: positionRewards ? `${claimableRewards}` : "-",
      stakedBalance: stakedBalance?.toFixed() ?? "-",
      stakedGns: stakedGnsBalance?.toFixed() ?? "-",
      unstakedLP: isPositionDataAvailable ? `${unStakedBalance}` : "-",
      loadingBalance: isLoadingAvailableBalance,
      loadingPositions: isLoadingPosition || isLoadingGns,
      loadingRewards: isLoadingRewards,
      totalClaimedRewards: positionRewards ? `${totalClaimedRewards}` : "-",
    };
  }, [
    connected,
    isSwitchNetwork,
    availableBalanceStr,
    claimableRewards,
    stakedBalance,
    stakedGnsBalance,
    unStakedBalance,
    isLoadingAvailableBalance,
    isLoadingPosition,
    isLoadingGns,
    isLoadingRewards,
    totalClaimedRewards,
    hasAvailableBalance,
    isPositionDataAvailable,
    positionRewards,
  ]);

  return (
    <>
      <WalletBalance
        connected={connected}
        balanceSummaryInfo={balanceSummaryInfo}
        balanceDetailInfo={balanceDetailInfo}
        deposit={deposit}
        withdraw={withdraw}
        claimAll={claimAllReward}
        breakpoint={breakpoint}
        isSwitchNetwork={isSwitchNetwork}
        loadngTransactionClaim={loadngTransactionClaim}
        positionRewards={positionRewards ?? null}
        positionSummary={positionSummary ?? null}
        tokens={tokens}
        tokenPrices={tokenPrices}
        walletType={walletType}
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

export default WalletBalanceContainer;
