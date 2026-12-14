import BigNumber from "bignumber.js";
import { useAtom } from "jotai";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } from "@common/values";
import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { useTokenAmountInput } from "@hooks/token/data/use-token-amount-input";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolDetailModel } from "@models/pool/pool-detail-model";
import { TokenBalanceInfo } from "@models/token/token-balance-info";
import { TokenModel } from "@models/token/token-model";
import { useGetIncentiveCreationDeposit, useGetPoolDetailByPath } from "@query/pools";
import PoolDetailData from "@repositories/pool/mock/pool-detail.json";
import { EarnState } from "@states/index";
import { makeDisplayTokenAmountString } from "@utils/token-utils";

import PoolIncentivize from "../../components/pool-incentivize/PoolIncentivize";
import { useIncentivizePoolModal } from "@hooks/pool/ui/use-incentivize-pool-modal";

const tokenBalances: TokenBalanceInfo[] = [];
const periods = [90, 180, 365];

const PoolAddIncentivizeContainer: React.FC = () => {
  const { t } = useTranslation();

  const [period, setPeriod] = useAtom(EarnState.period);
  const [startDate, setStartDate] = useAtom(EarnState.date);
  const [, setDataModal] = useAtom(EarnState.dataModal);
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const { getGnotPath } = useGnotToGnot();

  const { connected, connectAdenaClient, isSwitchNetwork } = useWallet();

  const [currentToken, setCurrentToken] = useState<TokenBalanceInfo | null>(null);
  const [poolDetail, setPoolDetail] = useState<PoolDetailModel | null>(null);
  const [token, setToken] = useState<TokenModel | null>(null);
  const tokenAmountInput = useTokenAmountInput(token);
  const { updateTokenPrices, walletBalances } = useTokenData(true);
  const { data: depositGnsAmount = DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } = useGetIncentiveCreationDeposit();
  const { data: poolDetailByPath, isError, refetch } = useGetPoolDetailByPath(poolPath, {
    enabled: !!poolPath,
  });
  const [, setPool] = useAtom(EarnState.pool);

  const currentPool = useMemo(() => {
    if (!poolPath || poolDetailByPath?.poolPath !== poolPath) return null;
    const tokenA = getGnotPath(poolDetailByPath.tokenA);
    const tokenB = getGnotPath(poolDetailByPath.tokenB);
    return {
      ...poolDetailByPath,
      tokenA: {
        ...poolDetailByPath.tokenA,
        name: tokenA.name,
        symbol: tokenA.symbol,
        displaySymbol: tokenA.displaySymbol,
        logoURI: tokenA.logoURI,
      },
      tokenB: {
        ...poolDetailByPath.tokenB,
        name: tokenB.name,
        symbol: tokenB.symbol,
        displaySymbol: tokenB.displaySymbol,
        logoURI: tokenB.logoURI,
      },
    };
  }, [poolDetailByPath, poolPath, getGnotPath]);

  useEffect(() => {
    setPool(currentPool);
    return () => setPool(null);
  }, [currentPool, setPool]);

  useEffect(() => {
    setDataModal(tokenAmountInput);
  }, [tokenAmountInput.amount, token]);

  const { openModal } = useIncentivizePoolModal({ poolPath: poolPath || "" });

  useEffect(() => {
    updateTokenPrices();
  }, []);

  const changeToken = useCallback((token: TokenModel) => {
    setToken(token);
  }, []);

  useEffect(() => {
    setPoolDetail(PoolDetailData.pool as PoolDetailModel);
  }, []);

  const selectPool = useCallback(
    (poolId: string) => {
      if (currentPool?.id === poolId) setPool(currentPool);
    },
    [currentPool, setPool],
  );

  const selectToken = useCallback((path: string) => {
    const token = tokenBalances.find(token => token.path === path);
    if (token) {
      setCurrentToken(token);
    }
  }, []);

  const handleConfirmIncentivize = useCallback(() => {
    if (!connected) {
      connectAdenaClient();
    } else if (currentPool && currentPool.poolPath === poolPath) {
      setPool(currentPool);
      openModal();
    }
  }, [connected, connectAdenaClient, currentPool, openModal, poolPath, setPool]);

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
    <>
      {isError && !currentPool && (
        <div role="alert">
          {t("Error:issues")}{" "}
          <button type="button" onClick={() => void refetch()}>
            {t("Pool:chart.retry")}
          </button>
        </div>
      )}
      <PoolIncentivize
        pools={currentPool ? [currentPool] : []}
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
        isDisabledSelect
      />
    </>
  );
};

export default PoolAddIncentivizeContainer;
