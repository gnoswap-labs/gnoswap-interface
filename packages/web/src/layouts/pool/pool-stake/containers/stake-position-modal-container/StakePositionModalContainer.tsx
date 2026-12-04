import { useMemo } from "react";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useAddress } from "@hooks/common/use-address";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import { useClearModal } from "@hooks/common/use-clear-modal";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { useReferral } from "@hooks/common/use-referral";
import { useTransactionConfirmModal } from "@hooks/common/use-transaction-confirm-modal";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { useGetPoolList, useRefetchGetPoolDetailByPath } from "@query/pools";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { StakePositionsRequest } from "@repositories/position/request";
import { delay } from "@utils/common";
import { formatPoolPairAmount } from "@utils/new-number-utils";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

import StakePositionModal from "../../components/stake-position-modal/StakePositionModal";

interface StakePositionModalContainerProps {
  positions: PoolPositionModel[];
  refetchPositions: () => Promise<void>;
}

const StakePositionModalContainer = ({ positions, refetchPositions }: StakePositionModalContainerProps) => {
  const router = useCustomRouter();
  const { account, walletClient, currentChainId } = useWallet();
  const { address } = useAddress();
  const { broadcastRejected, broadcastSuccess, broadcastLoading, broadcastError } = useBroadcastHandler();
  const { enqueueEvent } = useTransactionEventStore();

  const poolPath = router.getPoolPath();

  // Refetch functions
  const { invalidateQueryKey } = useInvalidateQueries();
  const { refetch: refetchPools } = useGetPoolList();
  const { refetch: refetchPoolDetails } = useRefetchGetPoolDetailByPath(poolPath);

  const { positionRepository } = useGnoswapContext();

  const { getNextReferralAddress, removeReferrerFromLocalStorage } = useReferral();
  const clearModal = useClearModal();
  const { updateBalances } = useTokenData(true);

  const { getMessage } = useMessage();

  const handleRefreshData = async () => {
    invalidateQueryKey("StakePosition", [
      [QUERY_KEY.pools],
      [QUERY_KEY.positions, currentChainId, address],
      [QUERY_KEY.positionSummary, currentChainId, address],
      [QUERY_KEY.poolDetail, poolPath],
      [QUERY_KEY.poolLiquidityTicks],
      [QUERY_KEY.poolStakingSummary],
    ]);
    await Promise.all([refetchPositions(), refetchPools(), refetchPoolDetails()]);
  };

  const onCloseConfirmTransactionModal = () => {
    clearModal();
    if (poolPath) {
      router.push(`/earn/pool?poolPath=${poolPath}`);
    }
  };

  const { openModal: openTransactionConfirmModal } = useTransactionConfirmModal();

  // Group balances by token path across the selected positions. With same-pool
  // selection this collapses to the pool's tokenA/tokenB exactly as before;
  // with a mixed-pool selection it keeps the (symbol, amount) pairs consistent
  // instead of mislabeling sums under positions[0]'s tokens.
  const pooledTokenInfos = useMemo(() => {
    const grouped = new Map<string, { token: (typeof positions)[number]["pool"]["tokenA"]; amount: number }>();

    const add = (token: (typeof positions)[number]["pool"]["tokenA"], balance: string | number | null | undefined) => {
      if (!token?.path) return;
      const rawAmount = Number(balance ?? 0);
      const amount = Number.isFinite(rawAmount) ? rawAmount : 0;

      const existing = grouped.get(token.path);
      if (existing) {
        existing.amount += amount;
      } else {
        grouped.set(token.path, { token, amount });
      }
    };

    for (const position of positions) {
      add(position.pool.tokenA, position.tokenABalance);
      add(position.pool.tokenB, position.tokenBBalance);
    }

    return Array.from(grouped.values());
  }, [positions]);

  const stakeOnSubmit = async (): Promise<void> => {
    const address = account?.address;
    if (!address) {
      return;
    }

    const messageData = toPoolPairMessageData(
      pooledTokenInfos.map(({ token, amount }) => ({
        token,
        displayAmount: formatPoolPairAmount(amount, { decimals: token.decimals, isKMB: false }),
      })),
    );
    if (!messageData) {
      openTransactionConfirmModal();
      broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
      return;
    }

    const request: StakePositionsRequest = {
      lpTokenIds: positions.map(position => position.id.toString()),
      caller: address,
      referrerAddress: getNextReferralAddress(),
    };
    if (walletClient?.getWalletType() === "ADENA") {
      broadcastLoading(getMessage(DexEvent.STAKE, "pending", messageData));
    }

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.stakePositions(request));
      if (outcome.kind === "success" || outcome.kind === "failed") {
        enqueueEvent({
          txHash: outcome.txHash,
          action: DexEvent.STAKE,
          visibleEmitResult: true,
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
    } catch (err) {
      console.error("StakePositions Error: ", err);
      outcome = { kind: "error" };
    }

    openTransactionConfirmModal();
    switch (outcome.kind) {
      case "success":
        broadcastSuccess(
          getMessage(DexEvent.STAKE, "success", messageData, outcome.txHash),
          onCloseConfirmTransactionModal,
        );
        removeReferrerFromLocalStorage();
        break;
      case "rejected":
        broadcastRejected(getMessage(DexEvent.STAKE, "error", messageData));
        break;
      default:
        // On-chain failures and errors, including missing responses and repository exceptions.
        broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
    }
  };

  return <StakePositionModal positions={positions} close={clearModal} onSubmit={stakeOnSubmit} />;
};

export default StakePositionModalContainer;
