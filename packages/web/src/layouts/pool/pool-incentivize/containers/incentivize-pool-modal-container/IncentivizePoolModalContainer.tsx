import BigNumber from "bignumber.js";
import { useAtom, useStore } from "jotai";
import { useMemo, useRef } from "react";

import { DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } from "@common/values";
import { GNS_TOKEN } from "@common/values/token-constant";
import { GNS_TOKEN_PATH } from "@constants/environment.constant";
import { useAddress } from "@hooks/common/use-address";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import {
  useGetIncentiveCreationDeposit,
  useRefetchGetPoolDetailByPath,
} from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { useGetPoolStakingListByAddress } from "@query/pools/use-get-pool-staking-list-by-address";
import { DexEvent } from "@repositories/common";
import { isCurrentWallet } from "@hooks/wallet/data/use-wallet.util";
import { EarnState } from "@states/index";

import IncentivizePoolModal from "../../components/incentivize-pool-modal/IncentivizePoolModal";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { CreateExternalIncentiveRequest } from "@repositories/pool/request/create-external-incentive-request";
import { makeDisplayTokenAmountString, withTokenRouteMetadata } from "@utils/token-utils";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

const DAY_TIME = 24 * 60 * 60;
const MILLISECONDS = 1000;

interface IncentivizePoolModalContainerProps {
  poolPath?: string;
}

const IncentivizePoolModalContainer: React.FC<IncentivizePoolModalContainerProps> = ({ poolPath }) => {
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
  const initialPoolPath = useRef(pool?.poolPath);
  const initialRoutePoolPath = useRef(router.getPoolPath());
  const { address } = useAddress();

  // refetch functions
  const { tokens, isFetched: isFetchedTokens, updateBalances, displayBalanceStringMap } = useTokenData(true);
  const { refetch: refetchPositions } = usePositionData({ address });

  const { invalidateQueryKey } = useInvalidateQueries();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(poolPath);
  const { refetch: refetchStakingList } = useGetPoolStakingListByAddress(address || "");
  const { data: incentiveCreationDepositGnsAmount = DEFAULT_INCENTIVE_CREATION_DEPOSIT_GNS_AMOUNT } =
    useGetIncentiveCreationDeposit();

  const canSubmit = useMemo(() => {
    if (
      !pool ||
      pool.poolPath !== initialPoolPath.current ||
      router.getPoolPath() !== initialRoutePoolPath.current ||
      (poolPath && pool.poolPath !== poolPath) ||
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
  }, [account, dataModal, displayBalanceStringMap, incentiveCreationDepositGnsAmount, isSwitchNetwork, pool, poolPath, router]);

  const onCloseConfirmTransactionModal = () => {
    clearModal();

    const pathName = router.pathname;
    if (pathName === "/earn/incentivize") {
      router.push("/earn");
    } else {
      router.push(router.asPath.replace("/incentivize", ""));
    }
  };

  const beginFeedback = useTxOutcomeFeedback({
    event: DexEvent.ADD_INCENTIVE,
    onSuccessClose: onCloseConfirmTransactionModal,
  });

  const parseIncentiveSubmit = () => {
    if (
      !canSubmit ||
      !pool ||
      store.get(EarnState.pool)?.poolPath !== initialPoolPath.current ||
      router.getPoolPath() !== initialRoutePoolPath.current ||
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

    const messageData = {
      tokenAAmount: BigNumber(dataModal.amount).toFormat(),
      tokenASymbol: dataModal.token.symbol,
    };

    const request: CreateExternalIncentiveRequest = {
      poolPath: pool.poolPath,
      rewardToken: withTokenRouteMetadata(dataModal.token, tokens),
      gnsToken: tokens.find(token => token.path === GNS_TOKEN_PATH) ?? GNS_TOKEN,
      rewardAmount: dataModal.amount,
      incentiveCreationDepositGnsAmount,
      startTime,
      endTime,
    };

    return { request, messageData };
  };

  const createExternalIncentive = async (): Promise<void> => {
    const ready = parseIncentiveSubmit();
    if (!ready) return;

    const { showResult, showPending } = beginFeedback();
    showPending(ready.messageData);

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await poolRepository.createExternalIncentive(ready.request));
    } catch (err) {
      console.error("CreateExternalIncentive Error: ", err);
      outcome = { kind: "error" };
    }

    showResult(outcome, ready.messageData);

    if (outcome.kind === "success" || outcome.kind === "failed") {
      enqueueEvent({
        txHash: outcome.txHash,
        action: DexEvent.ADD_INCENTIVE,
        visibleEmitResult: true,
        formatData: () => ready.messageData,
        onEmit: async () => {
          void invalidateQueryKey("AddIncentive", [[QUERY_KEY.pools]]);
          refetchPositions();
          refetchPoolDetails();
          refetchStakingList();
        },
        onUpdate: async () => {
          updateBalances();
        },
      });
    }
  };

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
