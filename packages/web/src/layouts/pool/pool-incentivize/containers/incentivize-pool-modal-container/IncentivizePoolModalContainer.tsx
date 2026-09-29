import BigNumber from "bignumber.js";
import { useQueryClient } from "@tanstack/react-query";
import { useAtom, useStore } from "jotai";
import { useCallback, useMemo, useRef } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } from "@common/values";
import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { useAddress } from "@hooks/common/use-address";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useMessage } from "@hooks/common/use-message";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import {
  useGetIncentiveCreationDeposit,
  useGetIncentivizePoolList,
  useGetPoolList,
  useRefetchGetPoolDetailByPath,
} from "@query/pools";
import { useGetPoolStakingListByAddress } from "@query/pools/use-get-pool-staking-list-by-address";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { EarnState } from "@states/index";

import IncentivizePoolModal from "../../components/incentivize-pool-modal/IncentivizePoolModal";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CreateExternalIncentiveRequest } from "@repositories/pool/request/create-external-incentive-request";
import { makeDisplayTokenAmountString, withTokenRouteMetadata } from "@utils/token-utils";

const DAY_TIME = 24 * 60 * 60;
const MILLISECONDS = 1000;

interface IncentivizePoolModalContainerProps {
  poolPath?: string;
}

const IncentivizePoolModalContainer: React.FC<IncentivizePoolModalContainerProps> = ({ poolPath }) => {
  const { broadcastSuccess, broadcastError, broadcastRejected, broadcastLoading } = useBroadcastHandler();
  const { enqueueEvent } = useTransactionEventStore();
  const router = useRouter();
  const clearModal = useClearModal();
  const { poolRepository } = useGnoswapContext();
  const [period] = useAtom(EarnState.period);
  const [startDate] = useAtom(EarnState.date);
  const [dataModal] = useAtom(EarnState.dataModal);
  const [pool] = useAtom(EarnState.pool);

  const { walletClient, account, isSwitchNetwork } = useWallet();
  const initialWallet = useRef({ address: account?.address, chainId: account?.chainId });
  const store = useStore();
  const { address } = useAddress();

  // refetch functions
  const { tokens, isFetched: isFetchedTokens, updateBalances, displayBalanceStringMap } = useTokenData(true);
  const gnsToken = useMemo(() => tokens.find(token => token.path === GNS_TOKEN_PATH) ?? GNS_TOKEN, [tokens]);
  const { refetch: refetchPositions } = usePositionData({ address, scopeId: "IncentivizePoolModalContainer" });

  const { refetch: refetchPools } = useGetPoolList();
  const { refetch: refetchIncentivizePools } = useGetIncentivizePoolList();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(poolPath);
  const { refetch: refetchStakingList } = useGetPoolStakingListByAddress(address || "");
  const queryClient = useQueryClient();
  const { data: incentiveCreationDepositGnsAmount = DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } =
    useGetIncentiveCreationDeposit();

  const canSubmit = useMemo(() => {
    if (
      !account?.address ||
      isSwitchNetwork ||
      account.address !== initialWallet.current.address ||
      account.chainId !== initialWallet.current.chainId ||
      !dataModal?.token
    ) {
      return false;
    }
    const token = dataModal.token;
    const rewardBalance = displayBalanceStringMap[token.path] ?? displayBalanceStringMap[token.priceID];
    const gnsBalance = displayBalanceStringMap[GNS_TOKEN.path] ?? displayBalanceStringMap[GNS_TOKEN.priceID];
    const amount = BigNumber(dataModal.amount);
    const deposit = makeDisplayTokenAmountString(GNS_TOKEN, incentiveCreationDepositGnsAmount);
    if (
      rewardBalance == null ||
      gnsBalance == null ||
      deposit == null ||
      !amount.isFinite() ||
      !amount.isGreaterThan(0)
    ) {
      return false;
    }
    const requiredReward = token.path === GNS_TOKEN_PATH ? amount.plus(deposit) : amount;
    return requiredReward.isLessThanOrEqualTo(rewardBalance) && BigNumber(deposit).isLessThanOrEqualTo(gnsBalance);
  }, [account, dataModal, displayBalanceStringMap, incentiveCreationDepositGnsAmount, isSwitchNetwork]);

  const { getMessage } = useMessage();

  const onCloseConfirmTransactionModal = useCallback(() => {
    clearModal();

    const pathName = router.pathname;
    if (pathName === "/earn/incentivize") {
      router.push("/earn");
    } else {
      router.push(router.asPath.replace("/incentivize", ""));
    }
  }, [clearModal, router]);

  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal({
    closeCallback: onCloseConfirmTransactionModal,
  });

  const buildWalletCreateIncentiveAction = async (request: CreateExternalIncentiveRequest) => {
    return poolRepository.createExternalIncentive(request);
  };

  const createExternalIncentive = useCallback(async () => {
    if (
      !canSubmit ||
      !pool ||
      !dataModal?.token ||
      !address ||
      !isFetchedTokens ||
      !isCurrentWallet(store, account, walletClient)
    ) {
      return null;
    }
    const startUTCDate = Date.UTC(startDate.year, startDate.month - 1, startDate.date, 0, 0, 0, 0);
    // `startTime` is current UTC time to Unix timestamp
    const startTime = new Date(startUTCDate).getTime() / MILLISECONDS;
    // `endTime` adds the period time to the start unix time.
    const endTime = startTime + period * DAY_TIME;

    const displayAmount = BigNumber(dataModal.amount).toFormat();

    const walletType = walletClient?.getWalletType();

    const request: CreateExternalIncentiveRequest = {
      poolPath: pool.poolPath,
      rewardToken: withTokenRouteMetadata(dataModal.token, tokens),
      gnsToken,
      rewardAmount: dataModal.amount || "0",
      incentiveCreationDepositGnsAmount,
      startTime,
      endTime,
    };

    if (walletType === "ADENA") {
      broadcastLoading(
        getMessage(DexEvent.ADD_INCENTIVE, "pending", {
          tokenAAmount: displayAmount,
          tokenASymbol: dataModal?.token?.symbol,
        }),
      );
    }

    const result = await buildWalletCreateIncentiveAction(request);

    if (result) {
      if (result.code === 0 || result.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
        enqueueEvent({
          txHash: result.data?.hash,
          action: DexEvent.ADD_INCENTIVE,
          visibleEmitResult: true,
          formatData: () => ({
            tokenAAmount: displayAmount,
            tokenASymbol: dataModal?.token?.symbol,
          }),
          onEmit: async () => {
            refetchPools();
            refetchPositions();
            refetchIncentivizePools();
            refetchPoolDetails();
            refetchStakingList();
            queryClient.invalidateQueries({
              queryKey: [QUERY_KEY.poolStakingList, request.poolPath],
              exact: true,
              refetchType: "all",
            });
          },
          onUpdate: async () => {
            updateBalances();
          },
        });
      }
      if (result.code === 0) {
        openTransactionConfirmModal();
        broadcastSuccess(
          getMessage(
            DexEvent.ADD_INCENTIVE,
            "success",
            {
              tokenAAmount: displayAmount,
              tokenASymbol: dataModal?.token?.symbol,
            },
            result.data?.hash,
          ),
        );
      } else if (
        result.code === ERROR_VALUE.TRANSACTION_REJECTED.status /// 4000
      ) {
        broadcastRejected(
          getMessage(DexEvent.ADD_INCENTIVE, "error", {
            tokenAAmount: displayAmount,
            tokenASymbol: dataModal?.token?.symbol,
          }),
        );
        openTransactionConfirmModal();
      } else {
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
        openTransactionConfirmModal();
      }
    }
    return result;
  }, [
    address,
    canSubmit,
    account,
    store,
    walletClient,
    poolRepository,
    dataModal,
    incentiveCreationDepositGnsAmount,
    gnsToken,
    tokens,
    isFetchedTokens,
    period,
    pool,
    router,
    startDate.date,
    startDate.month,
    startDate.year,
  ]);

  return (
    <IncentivizePoolModal
      close={clearModal}
      onSubmit={createExternalIncentive}
      disabled={!canSubmit}
      data={dataModal}
      date={startDate}
      period={period}
      pool={pool}
    />
  );
};

export default IncentivizePoolModalContainer;
