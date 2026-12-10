import { useQueryClient } from "@tanstack/react-query";
import BigNumber from "bignumber.js";
import { useEffect, useMemo, useRef, useState } from "react";

import { useClearModal } from "@hooks/common/use-clear-modal";
import useRouter from "@hooks/common/use-custom-router";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { useTxOutcomeFeedback } from "@hooks/common/use-tx-outcome-feedback";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { usePositionsRewards } from "@hooks/pool/data/use-positions-rewards";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { DexEvent } from "@repositories/common";
import { RemoveLiquidityRequest } from "@repositories/position/request";
import { PositionConverter } from "@services/converters/position";
import { checkGnotPath, toReceivedToken } from "@utils/common";
import { createPoolMutationRefresh } from "@utils/pool-cache";
import { toPoolPairMessageData } from "@utils/pool-tx-message";
import { markPositionRemovalsIndexed, recordConfirmedPositionRemovals } from "@utils/position-removal-cache";
import { toTxOutcome, type TxOutcome } from "@utils/tx-outcome";

import RemovePositionModal from "../../components/remove-position-modal/RemovePositionModal";

interface RemovePositionModalContainerProps {
  poolPath: string | null;
  selectedIds: number[];
  openedAddress: string | undefined;
  openedChainId: string;
  openedPositionId: string | null;
}

let nextConfirmationQueryScope = 0;

const RemovePositionModalContainer = ({
  poolPath,
  selectedIds,
  openedAddress,
  openedChainId,
  openedPositionId,
}: RemovePositionModalContainerProps) => {
  const { account, connected, currentChainId } = useWallet();
  const [invalidated, setInvalidated] = useState(false);
  const [confirmationQueryScope, setConfirmationQueryScope] = useState(() => ++nextConfirmationQueryScope);
  const { isError: isPoolError, updatePools } = usePoolData();
  const { positionRepository } = useGnoswapContext();
  const queryClient = useQueryClient();

  const router = useRouter();
  const clearModal = useClearModal();
  const { enqueueEvent } = useTransactionEventStore();

  const scopeMatches =
    connected &&
    !!openedAddress &&
    account?.address === openedAddress &&
    currentChainId === openedChainId &&
    router.getPoolPath() === poolPath &&
    router.getPositionId() === openedPositionId;
  const { positions, loading, isError, isPositionDataAvailable } = usePositionData({
    poolPath,
    withClosed: false,
    staked: false,
    fetchAll: true,
    // Do not reuse the page's cached or already-running scan for a new confirmation.
    queryScope: confirmationQueryScope,
    queryOption: { enabled: !!poolPath && scopeMatches && !invalidated, cacheTime: 0, retry: false },
  });
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedPositions = useMemo(
    () =>
      PositionConverter.convertPositions(
        scopeMatches && !invalidated
          ? positions.filter(position => position.poolPath === poolPath && !position.staked && !position.closed && selectedIdSet.has(position.id))
          : [],
      ),
    [invalidated, positions, poolPath, scopeMatches, selectedIdSet],
  );
  useEffect(() => {
    if (
      !scopeMatches ||
      (isPositionDataAvailable &&
        !loading &&
        !isError &&
        selectedPositions.length !== selectedIds.length)
    ) {
      setInvalidated(true);
    }
  }, [scopeMatches, isPositionDataAvailable, loading, isError, selectedPositions.length, selectedIds.length]);
  const canSubmit =
    !invalidated &&
    scopeMatches &&
    !loading &&
    !isError &&
    isPositionDataAvailable &&
    selectedIds.length > 0 &&
    selectedPositions.length === selectedIds.length;
  const currentConfirmation = useRef({ canSubmit, scopeMatches, invalidated, isError, isPoolError, confirmationQueryScope, selectedPositions });
  currentConfirmation.current = { canSubmit, scopeMatches, invalidated, isError, isPoolError, confirmationQueryScope, selectedPositions };
  const mounted = useRef(true);
  const submitting = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const retryConfirmation = () => {
    const current = currentConfirmation.current;
    if (!mounted.current || !current.scopeMatches || current.invalidated || !current.isError ||
      current.confirmationQueryScope !== confirmationQueryScope) return;
    if (current.isPoolError) void updatePools();
    setConfirmationQueryScope(++nextConfirmationQueryScope);
  };
  const positionLiquidities = useMemo(
    () =>
      Object.fromEntries(
        selectedPositions.map(position => [position.lpTokenId, BigNumber(position.liquidity.toString())]),
      ),
    [selectedPositions],
  );

  // Refetch functions
  const { updateBalances } = useTokenData(true);
  const { pooledTokenInfos } = usePositionsRewards({
    positions: selectedPositions,
  });

  const closeAfterSuccess = () => {
    clearModal();
    router.push(router.asPath.replace("/remove", ""));
  };
  const beginFeedback = useTxOutcomeFeedback({
    event: DexEvent.REMOVE,
    onSuccessClose: closeAfterSuccess,
    closeFormOnFailure: true,
  });

  const removeOnSubmit = async (): Promise<void> => {
    const address = account?.address;
    const current = currentConfirmation.current;
    if (submitting.current || !mounted.current || !address || !canSubmit || !current.canSubmit ||
      current.confirmationQueryScope !== confirmationQueryScope || current.selectedPositions !== selectedPositions) {
      return;
    }

    submitting.current = true;
    try {
      await submitRemoval(address);
    } finally {
      submitting.current = false;
    }
  };

  const submitRemoval = async (address: string): Promise<void> => {
    const { showResult, showPending } = beginFeedback();
    const messageData = toPoolPairMessageData(pooledTokenInfos, toReceivedToken);
    if (!messageData) {
      showResult({ kind: "error" });
      return;
    }

    const lpTokenIds = selectedPositions.map(position => position.lpTokenId);
    const approveTokenPaths = [
      ...new Set(
        selectedPositions.flatMap(position => [
          position.pool.tokenA.wrappedPath || checkGnotPath(position.pool.tokenA.path),
          position.pool.tokenB.wrappedPath || checkGnotPath(position.pool.tokenB.path),
        ]),
      ),
    ];

    const request: RemoveLiquidityRequest = {
      lpTokenIds,
      positionLiquidities,
      tokenPaths: approveTokenPaths,
      caller: address,
    };

    showPending(messageData);

    let outcome: TxOutcome;
    try {
      outcome = toTxOutcome(await positionRepository.removeLiquidity(request));
    } catch (err) {
      console.error("RemoveLiquidity Error: ", err);
      outcome = { kind: "error" };
    }

    showResult(outcome, messageData);

    if (outcome.kind === "success" || outcome.kind === "failed") {
      const { txHash } = outcome;
      const refresh = createPoolMutationRefresh(queryClient, {
        poolPaths: selectedPositions.map(position => position.poolPath),
        chainId: currentChainId,
        address,
        updateBalances,
      });
      const fullyRemovedPositions = selectedPositions.filter(
        position =>
          position.liquidity > 0n && positionLiquidities[position.lpTokenId]?.eq(position.liquidity.toString()),
      );
      enqueueEvent({
        txHash,
        action: DexEvent.REMOVE,
        visibleEmitResult: true,
        checkWugnotTransfer: true,
        formatData: () => messageData,
        onUpdate: async status => {
          if (status === "SUCCESS") {
            recordConfirmedPositionRemovals(queryClient, currentChainId, address, txHash, fullyRemovedPositions);
          }
          await refresh.onUpdate(status);
        },
        onEmit: async status => {
          try {
            await refresh.onEmit(status);
          } finally {
            if (status === "SUCCESS") {
              markPositionRemovalsIndexed(queryClient, currentChainId, address, txHash);
            }
          }
        },
      });
    }
  };

  return (
    <RemovePositionModal
      selectedPositions={selectedPositions}
      disabled={!canSubmit}
      loading={scopeMatches && !invalidated && !isError && (loading || !isPositionDataAvailable)}
      scanError={scopeMatches && !invalidated && isError}
      onRetry={retryConfirmation}
      close={clearModal}
      onSubmit={removeOnSubmit}
    />
  );
};

export default RemovePositionModalContainer;
