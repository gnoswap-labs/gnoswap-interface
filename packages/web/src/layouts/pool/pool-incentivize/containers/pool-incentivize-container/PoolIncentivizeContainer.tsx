import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } from "@common/values";
import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import useDebounce from "@hooks/common/use-debounce";
import { useRetainedPoolTotal } from "@hooks/pool/data/use-retained-pool-total";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useTokenAmountInput } from "@hooks/token/data/use-token-amount-input";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useConnectWalletModal } from "@hooks/wallet/ui/use-connect-wallet-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolDetailModel } from "@models/pool/pool-detail-model";
import { TokenBalanceInfo } from "@models/token/token-balance-info";
import { TokenModel } from "@models/token/token-model";
import { useGetIncentiveCreationDeposit } from "@query/pools";
import { useGetPoolPage } from "@query/pools/use-get-pool-page";
import PoolDetailData from "@repositories/pool/mock/pool-detail.json";
import { EarnState } from "@states/index";
import { getMinimumIncentiveStartDate, isIncentiveStartDateValid } from "@states/earn";
import { makeDisplayTokenAmountString } from "@utils/token-utils";

import PoolIncentivize from "../../components/pool-incentivize/PoolIncentivize";
import { useIncentivizePoolModal } from "@hooks/pool/ui/use-incentivize-pool-modal";

const tokenBalances: TokenBalanceInfo[] = [];
const periods = [90, 180, 365];
const POOL_PAGE_SIZE = 10;

const PoolIncentivizeContainer: React.FC = () => {
  const { t } = useTranslation();

  const [period, setPeriod] = useAtom(EarnState.period);
  const [startDate, setStartDate] = useAtom(EarnState.date);
  const [, setDataModal] = useAtom(EarnState.dataModal);
  const [currentPool, setCurrentPool] = useAtom(EarnState.pool);

  const { connected, isSwitchNetwork } = useWallet();

  const [currentToken, setCurrentToken] = useState<TokenBalanceInfo | null>(null);
  const [poolDetail, setPoolDetail] = useState<PoolDetailModel | null>(null);
  const [token, setToken] = useState<TokenModel | null>(null);
  const tokenAmountInput = useTokenAmountInput(token);
  const { updateTokenPrices, walletBalances } = useTokenData(true);
  const [poolPage, setPoolPage] = useState(1);
  const [poolSearch, setPoolSearch] = useState("");
  const [isPoolSelectorOpen, setPoolSelectorOpen] = useState(false);
  const debouncedPoolSearch = useDebounce(poolSearch, 250);
  const {
    data: poolPageData,
    isLoading: isLoadingPoolPage,
    isError: isPoolPageError,
    refetch: refetchPoolPage,
  } = useGetPoolPage(
    { page: poolPage, limit: POOL_PAGE_SIZE, search: debouncedPoolSearch || undefined },
    { enabled: isPoolSelectorOpen && poolSearch === debouncedPoolSearch },
  );
  const totalCount = useRetainedPoolTotal(poolSearch, poolSearch === debouncedPoolSearch ? poolPageData?.totalCount : undefined);
  const pools = poolSearch === debouncedPoolSearch ? poolPageData?.items ?? [] : [];
  useEffect(() => {
    if (!poolPageData || poolSearch !== debouncedPoolSearch) return;
    const lastPage = Math.max(1, Math.ceil(poolPageData.totalCount / POOL_PAGE_SIZE));
    if (poolPage > lastPage) setPoolPage(lastPage);
  }, [debouncedPoolSearch, poolPage, poolPageData, poolSearch]);
  const { data: depositGnsAmount = DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } = useGetIncentiveCreationDeposit();
  const { getGnotPath } = useGnotToGnot();

  const { openModal: openConnectWalletModal } = useConnectWalletModal();

  useEffect(() => {
    setDataModal(tokenAmountInput);
  }, [tokenAmountInput.amount, token]);

  const { openModal } = useIncentivizePoolModal();

  useEffect(() => {
    updateTokenPrices();
    setCurrentPool(null);

    return () => {
      setPeriod(EarnState.period.init);
      setStartDate(EarnState.date.init);
    };
  }, []);

  const changeToken = useCallback((token: TokenModel) => {
    setToken(token);
  }, []);

  useEffect(() => {
    setPoolDetail(PoolDetailData.pool as PoolDetailModel);
  }, []);

  const selectPool = useCallback(
    (poolId: string) => {
      const pool = pools.find(pool => pool.id === poolId);
      if (pool) {
        const tokenA = getGnotPath(pool.tokenA);
        const tokenB = getGnotPath(pool.tokenB);
        setCurrentPool({
          ...pool,
          tokenA: {
            ...pool.tokenA,
            path: tokenA.path,
            symbol: tokenA.symbol,
            displaySymbol: tokenA.displaySymbol,
            logoURI: tokenA.logoURI,
          },
          tokenB: {
            ...pool.tokenB,
            path: tokenB.path,
            symbol: tokenB.symbol,
            displaySymbol: tokenB.displaySymbol,
            logoURI: tokenB.logoURI,
          },
        });
      }
    },
    [getGnotPath, pools, setCurrentPool],
  );

  const selectToken = useCallback((path: string) => {
    const token = tokenBalances.find(token => token.path === path);
    if (token) {
      setCurrentToken(token);
    }
  }, []);

  const handleConfirmIncentivize = useCallback(() => {
    if (!connected) {
      openConnectWalletModal();
      return;
    }

    if (!isIncentiveStartDateValid(startDate)) {
      setStartDate(getMinimumIncentiveStartDate());
      return;
    }

    openModal();
  }, [connected, openConnectWalletModal, openModal, setStartDate, startDate]);

  const btnStatus: { text: string; disabled: boolean } = useMemo(() => {
    const depositDisplayAmount = makeDisplayTokenAmountString(GNS_TOKEN, depositGnsAmount) ?? "0";
    const depositRawAmount = depositGnsAmount;

    if (!connected) {
      return {
        text: t("common:btn.walletLogin"),
        disabled: true,
      };
    }
    if (isSwitchNetwork) {
      return {
        text: t("IncentivizePool:submitBtn.switch"),
        disabled: true,
      };
    }
    if (!currentPool) {
      return {
        text: t("IncentivizePool:submitBtn.selectPool"),
        disabled: true,
      };
    }
    if (!BigNumber(tokenAmountInput.amount || "0").isGreaterThan(0)) {
      return {
        text: t("IncentivizePool:submitBtn.enterAmt"),
        disabled: true,
      };
    }
    if (BigNumber(tokenAmountInput.amount).isLessThan("0.000001")) {
      return {
        text: t("IncentivizePool:submitBtn.amtTooLow"),
        disabled: true,
      };
    }
    if (BigNumber(tokenAmountInput.amount).isGreaterThan(tokenAmountInput.balance.replace(/,/g, ""))) {
      return {
        text: t("common:btn.insuffiBal"),
        disabled: true,
      };
    }
    if (
      (token?.path === GNS_TOKEN_PATH &&
        BigNumber(tokenAmountInput.amount).plus(depositDisplayAmount).isGreaterThan(tokenAmountInput.balance.replace(/,/g, ""))) ||
      (token?.path !== GNS_TOKEN_PATH && BigNumber(depositRawAmount).isGreaterThan(walletBalances[GNS_TOKEN_PATH] ?? "0"))
    )
      return {
        text: t("IncentivizePool:submitBtn.insuffiDep"),
        disabled: true,
      };
    return {
      text: t("IncentivizePool:submitBtn.incentiPool"),
      disabled: false,
    };
  }, [
    connected,
    isSwitchNetwork,
    currentPool,
    tokenAmountInput.amount,
    tokenAmountInput.balance,
    token?.path,
    walletBalances,
    depositGnsAmount,
    t,
  ]);

  return (
    <PoolIncentivize
      pools={pools}
      poolPagination={{
        page: poolPage,
        pageSize: POOL_PAGE_SIZE,
        totalCount,
        search: poolSearch,
        isLoading: isLoadingPoolPage || poolSearch !== debouncedPoolSearch,
        isError: isPoolPageError && !poolPageData,
        onRetry: () => void refetchPoolPage(),
        onSearchChange: search => {
          setPoolSearch(search);
          setPoolPage(1);
        },
        onPageChange: setPoolPage,
        onOpenChange: setPoolSelectorOpen,
      }}
      selectedPool={currentPool}
      selectPool={selectPool}
      startDate={startDate}
      setStartDate={setStartDate}
      periods={periods}
      period={period}
      setPeriod={setPeriod}
      details={poolDetail}
      token={currentToken}
      tokens={tokenBalances}
      selectToken={selectToken}
      handleConfirmIncentivize={handleConfirmIncentivize}
      tokenAmountInput={tokenAmountInput}
      changeToken={changeToken}
      textBtn={btnStatus.text}
      disableButton={btnStatus.disabled}
      connected={connected}
    />
  );
};

export default PoolIncentivizeContainer;
