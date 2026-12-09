import BigNumber from "bignumber.js";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { ERROR_VALUE } from "@common/errors/adena";
import { useBroadcastHandler } from "@hooks/common/use-broadcast-handler";
import useRouter from "@hooks/common/use-custom-router";
import { useInvalidateQueries } from "@hooks/common/use-invalidate-queries";
import { useMessage } from "@hooks/common/use-message";
import { useWindowSize } from "@hooks/common/use-window-size";
import { usePoolData } from "@hooks/pool/data/use-pool-data";
import { buildClaimAllInputFromPositions, usePosition } from "@hooks/pool/data/use-position";
import { usePositionData } from "@hooks/pool/data/use-position-data";
import { PoolDetailPositionContext, usePoolDetailRoute } from "@hooks/pool/ui/use-pool-detail-route";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useGetUsernameByAddress } from "@query/address";
import { useGetPositionRewardSections } from "@query/portfolio";
import { useMakePoolPositions } from "@query/positions";
import { QUERY_KEY } from "@query/query-keys";
import { DexEvent } from "@repositories/common";
import { delay } from "@utils/common";
import { formatOtherPrice } from "@utils/new-number-utils";

import { BROADCAST_ERROR_VALUE } from "@common/errors/broadcast/broadcast-error";
import { useTransactionEventStore } from "@hooks/common/use-transaction-event-store";
import { DisplayPoolPositionModel, PoolPositionModel } from "@models/position/pool-position-model";
import { PositionConverter } from "@services/converters/position";
import MyLiquidity from "../../components/my-liquidity/MyLiquidity";
import { DEVICE_TYPE } from "@styles/media";
import { POSITION_PAGE_SIZE, useMyLiquidityPages } from "./use-my-liquidity-pages";


interface MyLiquidityContainerProps {
  addressContext: {
    urlAddress: string;
    connectAddress: string;
    isOwner: boolean;
  };
  isStakable: boolean;
}

const MyLiquidityContainer: React.FC<MyLiquidityContainerProps> = ({ isStakable, addressContext }) => {
  const { urlAddress, connectAddress } = addressContext;

  const address = useMemo(() => {
    return urlAddress || connectAddress;
  }, [urlAddress, connectAddress]);

  const router = useRouter();
  const { poolPath, targetPositionId, isPositionLink } = usePoolDetailRoute();
  const targetPosition = useContext(PoolDetailPositionContext);
  const scrolledPositionRef = useRef("");
  const divRef = useRef<HTMLDivElement | null>(null);
  const { breakpoint } = useWindowSize();
  const { connected: connectedWallet, isSwitchNetwork, account, currentChainId } = useWallet();
  const [currentIndex, setCurrentIndex] = useState(1);
  const { pools, isFetchedPools } = usePoolData();
  const normalizedAddress = useMemo(() => (address || "").toLowerCase(), [address]);
  const [isShowClosePosition, setIsShowClosedPosition] = useState(isPositionLink);
  const [hasLoadedPositionOnce, setHasLoadedPositionOnce] = useState(false);

  const positionScopeIdPrefix = useMemo(() => {
    return ["my-liquidity", currentChainId || "", address || "", poolPath || ""].join("-");
  }, [currentChainId, address, poolPath]);

  useEffect(() => {
    setHasLoadedPositionOnce(false);
  }, [currentChainId, address, poolPath]);

  const openPositionData = usePositionData({
    address,
    poolPath,
    page: 1,
    limit: POSITION_PAGE_SIZE,
    withClosed: false,
    scopeId: `${positionScopeIdPrefix}-open`,
    queryOption: {
      enabled: !!poolPath,
    },
  });

  const allPositionData = usePositionData({
    address,
    poolPath,
    page: 1,
    limit: POSITION_PAGE_SIZE,
    withClosed: true,
    scopeId: `${positionScopeIdPrefix}-all`,
    queryOption: {
      enabled: !!poolPath,
    },
  });

  const { data: positionRewards, isInitialLoading: isLoadingPositionRewards } = useGetPositionRewardSections(
    { address, poolPath: poolPath || undefined },
    { enabled: !!address && !!poolPath },
  );

  const activePositionData = isShowClosePosition ? allPositionData : openPositionData;
  const { positions, loading: isLoadingPosition, refetch: refetchPositions, totalPositionCount } = activePositionData;
  const pageData = useMyLiquidityPages({
    address,
    poolPath,
    withClosed: isShowClosePosition,
    totalCount: totalPositionCount,
    firstPageFetched: activePositionData.isFetchedPosition,
    targetPosition,
  });
  const { data: additionalPositions } = useMakePoolPositions(
    pageData.positions,
    pools,
    true,
    isFetchedPools,
    `${positionScopeIdPrefix}-${isShowClosePosition}`,
  );

  const positionPageNumbers = useMemo(() => {
    const result = new Map(pageData.pageNumbers);
    positions.forEach(position => result.set(position.lpTokenId, 1));
    if (targetPosition) result.set(targetPosition.lpTokenId, 1);
    return result;
  }, [pageData.pageNumbers, positions, targetPosition]);

  const loadedPositions = useMemo<PoolPositionModel[]>(() => {
    if (!address || !poolPath) return [];
    const seen = new Set<string>();
    return [...positions, ...additionalPositions].filter(position => {
      if (
        position.poolPath !== poolPath ||
        position.owner.toLowerCase() !== normalizedAddress ||
        (!isShowClosePosition && position.closed) ||
        seen.has(position.lpTokenId)
      ) return false;
      seen.add(position.lpTokenId);
      return true;
    });
  }, [address, poolPath, positions, additionalPositions, normalizedAddress, isShowClosePosition]);

  useEffect(() => {
    scrolledPositionRef.current = "";
    setIsShowClosedPosition(isPositionLink);
  }, [address, poolPath, targetPositionId, isPositionLink]);

  useEffect(() => {
    if (!isLoadingPosition) {
      setHasLoadedPositionOnce(true);
    }
  }, [isLoadingPosition]);

  const isHeaderLoading = useMemo(() => {
    return isLoadingPosition && !hasLoadedPositionOnce;
  }, [hasLoadedPositionOnce, isLoadingPosition]);

  const { invalidateQueryKey } = useInvalidateQueries();

  const handleRefreshData = useCallback(async () => {
    invalidateQueryKey("MyLiquidity, Claim", [
      [QUERY_KEY.tokenBalancesByAddress, address],
      [QUERY_KEY.positions, currentChainId, address],
      [QUERY_KEY.positionSummary, currentChainId, address],
      [QUERY_KEY.positionRewards, currentChainId, address],
      [QUERY_KEY.portfolioRewards, currentChainId, address],
      [QUERY_KEY.poolLiquidityTicks],
    ]);
  }, [invalidateQueryKey, currentChainId, address]);

  const { claimAll, claim } = usePosition(loadedPositions.filter(item => !item.closed));
  const [loadingTransactionClaim, setLoadingTransactionClaim] = useState(false);
  const { tokens, tokenPrices, updateBalances } = useTokenData(true);

  const { getMessage } = useMessage();

  const { beginBroadcast } = useBroadcastHandler();
  const { enqueueEvent } = useTransactionEventStore();

  const isOtherPosition = useMemo(() => {
    return Boolean(address) && address !== account?.address;
  }, [account?.address, address]);

  const accountPositions: DisplayPoolPositionModel[] = useMemo(() => {
    if (!address || !poolPath) return [];

    const filteredPositions = loadedPositions.filter(position => position.poolPath === poolPath);
    return PositionConverter.convertPositions(filteredPositions);
  }, [address, poolPath, loadedPositions]);

  useEffect(() => {
    const scrollTarget = `${targetPositionId}-${breakpoint}`;
    if (!targetPositionId || scrolledPositionRef.current === scrollTarget) return;
    if (!accountPositions.some(position => position.lpTokenId === targetPositionId)) return;

    const frame = requestAnimationFrame(() => {
      const anchor = document.getElementById(targetPositionId);
      const element = breakpoint === DEVICE_TYPE.MOBILE ? anchor?.nextElementSibling : anchor;
      if (!element) return;
      element.scrollIntoView({ behavior: "smooth", block: "start", inline: "center" });
      scrolledPositionRef.current = scrollTarget;
    });
    return () => cancelAnimationFrame(frame);
  }, [accountPositions, targetPositionId, breakpoint]);

  const visiblePositions = useMemo(() => {
    if (!address) {
      return false;
    }
    return true;
  }, [address]);

  const { data: addressName = "" } = useGetUsernameByAddress(address || "", {
    enabled: !!address,
  });

  const handleClickAddPosition = useCallback(() => {
    if (!poolPath) {
      return;
    }
    router.movePageWithPoolPath("POOL_ADD", poolPath);
  }, [poolPath]);

  const handleClickRemovePosition = useCallback(() => {
    if (!poolPath) {
      return;
    }
    router.movePageWithPoolPath("POOL_REMOVE", poolPath);
  }, [poolPath]);

  const handleScroll = () => {
    if (divRef.current) {
      const currentScrollX = divRef.current.scrollLeft;
      setCurrentIndex(Math.floor(currentScrollX / divRef.current.offsetWidth) + 1);
    }
  };

  const openedPosition = useMemo(() => {
    if (!address) {
      return [];
    }
    return (
      accountPositions
        .filter(item => !item.closed)
        .sort((a, b) =>
          (positionPageNumbers.get(a.lpTokenId) ?? 1) - (positionPageNumbers.get(b.lpTokenId) ?? 1) ||
          (BigNumber(b.positionUsdValue || 0).comparedTo(a.positionUsdValue || 0) ?? 0),
        ) ?? []
    );
  }, [address, accountPositions, positionPageNumbers]);

  const claimReward = useCallback(
    async (position: PoolPositionModel) => {
      const { broadcastSuccess, broadcastError, broadcastRejected, broadcastLoading } = beginBroadcast();
      if (!position) return;

      const amount = position.rewards.reduce((acc, item) => acc.plus(item.claimableUsd || 0), BigNumber(0));

      const messageData = {
        tokenAAmount: formatOtherPrice(amount, { isKMB: false }),
      };

      broadcastLoading(getMessage(DexEvent.CLAIM_FEE, "pending", messageData));

      setLoadingTransactionClaim(true);
      claim(position).then(response => {
        if (response) {
          if (response.code === 0 || response.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
            enqueueEvent({
              txHash: response?.data?.hash,
              action: DexEvent.CLAIM_FEE,
              visibleEmitResult: true,
              checkWugnotTransfer: true,
              formatData: () => {
                return messageData;
              },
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

          if (response.code === 0) {
            broadcastSuccess(getMessage(DexEvent.CLAIM_FEE, "success", messageData, response?.data?.hash));
            setLoadingTransactionClaim(false);
          } else if (response.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
            broadcastRejected(getMessage(DexEvent.CLAIM_FEE, "error", messageData), () => {});
            setLoadingTransactionClaim(false);
          } else {
            broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
            setLoadingTransactionClaim(false);
          }
        }
      });
    },
    [beginBroadcast, claim, refetchPositions, updateBalances],
  );

  const claimAllReward = () => {
    const { broadcastSuccess, broadcastError, broadcastRejected, broadcastLoading } = beginBroadcast();
    const amount = openedPosition
      .filter(item => !item.closed)
      .flatMap(item => item.rewards)
      .reduce((acc, item) => acc.plus(item.claimableUsd || 0), BigNumber(0));

    const messageData = {
      tokenAAmount: formatOtherPrice(amount, { isKMB: false }),
    };

    broadcastLoading(getMessage(DexEvent.CLAIM_FEE, "pending", messageData));

    setLoadingTransactionClaim(true);
    const claimAllInput = buildClaimAllInputFromPositions(openedPosition.filter(item => !item.closed));
    claimAll({ input: claimAllInput }).then(response => {
      if (response) {
        if (response.code === 0 || response.code === ERROR_VALUE.TRANSACTION_FAILED.status) {
          enqueueEvent({
            txHash: response?.data?.hash,
            action: DexEvent.CLAIM_FEE,
            visibleEmitResult: true,
            checkWugnotTransfer: true,
            formatData: () => {
              return messageData;
            },
            onUpdate: async () => {
              await updateBalances();
            },
            onEmit: async () => {
              await delay(1000);
              handleRefreshData();
            },
            onSuccess: handleRefreshData,
          });
        }

        if (response.code === 0) {
          broadcastSuccess(getMessage(DexEvent.CLAIM_FEE, "success", messageData, response?.data?.hash));
          setLoadingTransactionClaim(false);
        } else if (response.code === ERROR_VALUE.TRANSACTION_REJECTED.status) {
          broadcastRejected(getMessage(DexEvent.CLAIM_FEE, "error", messageData), () => {});
          setLoadingTransactionClaim(false);
        } else {
          broadcastError(BROADCAST_ERROR_VALUE.DEFAULT);
          setLoadingTransactionClaim(false);
        }
      }
    });
  };

  const handleSetIsClosePosition = () => {
    setIsShowClosedPosition(!isShowClosePosition);
  };

  const hasMeaningfulClosedToggle = useMemo(() => {
    return allPositionData.totalPositionCount > openPositionData.totalPositionCount;
  }, [allPositionData.totalPositionCount, openPositionData.totalPositionCount]);

  useEffect(() => {
    if (
      allPositionData.isFetchedPosition &&
      openPositionData.isFetchedPosition &&
      !hasMeaningfulClosedToggle &&
      isShowClosePosition
    ) {
      setIsShowClosedPosition(false);
    }
  }, [
    allPositionData.isFetchedPosition,
    hasMeaningfulClosedToggle,
    isShowClosePosition,
    openPositionData.isFetchedPosition,
  ]);

  const closedPosition = useMemo(() => {
    return (
      accountPositions
        .filter(item => item.closed)
        .sort((a, b) => {
          return (positionPageNumbers.get(a.lpTokenId) ?? 1) - (positionPageNumbers.get(b.lpTokenId) ?? 1) ||
            Number(a.id ?? 0) - Number(b.id ?? 0);
        }) ?? []
    );
  }, [accountPositions, positionPageNumbers]);

  const haveNotClosedPosition = useMemo(() => openedPosition.length > 0, [openedPosition.length]);

  const showClosePositionButton =
    allPositionData.isFetchedPosition && openPositionData.isFetchedPosition && hasMeaningfulClosedToggle;

  const isShowRemovePositionButton = useMemo(() => {
    if (!connectedWallet || isSwitchNetwork) {
      return false;
    }
    return haveNotClosedPosition;
  }, [connectedWallet, haveNotClosedPosition, isSwitchNetwork]);

  const firstPageError = activePositionData.isError;
  const isPositionPageError = firstPageError || pageData.isError;
  const showViewMorePositions = !!address && (isPositionPageError || pageData.hasMore || pageData.isFetchingPage);
  const isLoadingMorePositions = pageData.isFetchingPage || (firstPageError && activePositionData.isFetchingPosition);

  const handleViewMorePositions = useCallback(() => {
    if (firstPageError) {
      void activePositionData.refetch();
      return;
    }
    pageData.loadMore();
  }, [activePositionData, firstPageError, pageData]);

  return (
    <MyLiquidity
      address={address}
      isOwnerAddress={addressContext.isOwner}
      addressName={addressName}
      isOtherPosition={isOtherPosition}
      openedPosition={visiblePositions ? openedPosition : []}
      closedPosition={closedPosition}
      totalPositionCount={totalPositionCount}
      breakpoint={breakpoint}
      connected={connectedWallet}
      isSwitchNetwork={isSwitchNetwork}
      handleClickAddPosition={handleClickAddPosition}
      handleClickRemovePosition={handleClickRemovePosition}
      divRef={divRef}
      onScroll={handleScroll}
      currentIndex={currentIndex}
      claimAll={claimAllReward}
      claim={claimReward}
      isStakable={isStakable}
      isShowRemovePositionButton={isShowRemovePositionButton}
      loading={isLoadingPosition}
      isHeaderLoading={isHeaderLoading}
      loadingTransactionClaim={loadingTransactionClaim}
      isShowClosePosition={isShowClosePosition}
      handleSetIsClosePosition={handleSetIsClosePosition}
      isHiddenAddPosition={!!((address && account?.address && address !== account?.address) || !account?.address)}
      showClosePositionButton={showClosePositionButton}
      showClosedFilterRetry={!!address && !isShowClosePosition && allPositionData.isError}
      isRetryingClosedFilter={allPositionData.isFetchingPosition}
      handleRetryClosedFilter={allPositionData.refetch}
      tokenPrices={tokenPrices}
      tokens={tokens}
      positionRewards={positionRewards ?? null}
      isLoadingPositionRewards={isLoadingPositionRewards}
      showViewMorePositions={showViewMorePositions}
      isLoadingMorePositions={isLoadingMorePositions}
      isPositionPageError={isPositionPageError}
      handleViewMorePositions={handleViewMorePositions}
    />
  );
};

export default MyLiquidityContainer;
