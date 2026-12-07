import { useAtomValue } from "jotai";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAddress } from "@hooks/common/use-address";
import useCustomRouter from "@hooks/common/use-custom-router";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useIncentivizePool } from "@hooks/pool/data/use-incentivize-pool";
import { ThemeState } from "@states/index";
import { useGetAllTokenPrices } from "@query/token";
import { IncentivizePoolCardInfoWithPriceGrade } from "@models/pool/info/pool-card-info";

import IncentivizedPoolCardList from "../../components/incentivized-pool-card-list/IncentivizedPoolCardList";
import { checkGnotPath } from "@utils/common";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";

export interface PoolListProps {
  logo: string[];
  name: string[];
  fee: string;
  liquidity: string;
  apr: string;
  volume24h: string;
  fees24h: string;
  currentTick: string;
}

const IncentivizedPoolCardListContainer: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(1);
  const [page, setPage] = useState(1);
  const router = useCustomRouter();
  const { address } = useAddress();
  const [mobile, setMobile] = useState(false);
  const {
    data: incentivizePools = [],
    isFetched: isFetchedIncentivizedPools,
    isLoading: isLoadingIncentivizedPool,
    isError: isIncentivizedPoolError,
  } = useIncentivizePool(address);
  const { data: tokenPrices = {} } = useGetAllTokenPrices();
  const themeKey = useAtomValue(ThemeState.themeKey);
  const divRef = useRef<HTMLDivElement | null>(null);
  const { width } = useWindowSize();

  const incentivizePoolList: IncentivizePoolCardInfoWithPriceGrade[] = React.useMemo(() => {
    return incentivizePools.map(pool => {
      const tokenAPriceGrade =
        tokenPrices[checkGnotPath(pool.tokenA.path || "")]?.priceGradeType || TOKEN_PRICE_GRADE_TYPE.NONE;
      const tokenBPriceGrade =
        tokenPrices[checkGnotPath(pool.tokenB.path || "")]?.priceGradeType || TOKEN_PRICE_GRADE_TYPE.NONE;

      return {
        ...pool,
        tokenAPriceGrade,
        tokenBPriceGrade,
      };
    });
  }, [incentivizePools, tokenPrices]);

  const handleResize = () => {
    if (typeof window !== "undefined") {
      if (window.innerWidth < 920) setMobile(true);
      else setMobile(false);
    }
  };
  useEffect(() => {
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  const loadMore = useMemo(() => {
    return incentivizePools.length > page * 8;
  }, [incentivizePools.length, page]);

  const routeItem = (id: string) => {
    router.movePageWithPoolPath("POOL", id);
  };

  const handleClickLoadMore = useCallback(() => {
    if (page === 1) {
      setPage(prev => prev + 1);
    } else {
      setPage(1);
    }
  }, [page]);

  const handleScroll = useCallback(() => {
    if (divRef.current) {
      const itemGap = 12;
      const parentWidth = divRef.current.clientWidth;
      const children = divRef.current.children;
      const listChildWidth = divRef.current.children[0].clientWidth;
      const childrenLength = incentivizePools.length;

      const totalItemWidth = childrenLength * listChildWidth;
      const totalGapWidth = itemGap * (childrenLength - 1);

      const maxScrollWidth = totalItemWidth + totalGapWidth - parentWidth;
      const currentScrollX = divRef.current.scrollLeft;

      const maybeNextDisplayIndex = Math.floor(currentScrollX / (listChildWidth + itemGap)) + 2;

      const centerScreenX = document.body.clientWidth / 2;

      if (currentScrollX === 0) {
        setCurrentIndex(1);
        return;
      }

      if (maxScrollWidth === currentScrollX) {
        setCurrentIndex(childrenLength);
        return;
      }

      const getLengthFromElementCenterToScreenCenter = (element: Element | null) => {
        if (element) return Math.abs(element?.getBoundingClientRect().x + listChildWidth / 2 - centerScreenX);

        return -1;
      };

      const checkValidElement = (index: number) => {
        if (index < childrenLength) {
          return children[index];
        }
        return null;
      };

      if (childrenLength >= 3) {
        const maybeNextIndex = maybeNextDisplayIndex - 1;

        const previous1Element = checkValidElement(maybeNextIndex - 1);
        const currentElement = checkValidElement(maybeNextIndex);
        const next1Element = checkValidElement(maybeNextIndex + 1);

        const previousElementCenterXToScreenCenterX = getLengthFromElementCenterToScreenCenter(previous1Element);
        const currentElementCenterXToScreenCenterX = getLengthFromElementCenterToScreenCenter(currentElement);
        const nextElementCenterXToScreenCenterX = getLengthFromElementCenterToScreenCenter(next1Element);

        const minLength = Math.min(
          ...[
            previousElementCenterXToScreenCenterX,
            currentElementCenterXToScreenCenterX,
            nextElementCenterXToScreenCenterX,
          ],
        );

        const distanceMap = {
          [previousElementCenterXToScreenCenterX]: maybeNextDisplayIndex - 1,
          [currentElementCenterXToScreenCenterX]: maybeNextDisplayIndex,
          [nextElementCenterXToScreenCenterX]: maybeNextDisplayIndex + 1,
        };

        const nextIndex = distanceMap[minLength];

        if (nextIndex > childrenLength) {
          setCurrentIndex(childrenLength);
          return;
        }

        if (nextIndex < 1) {
          setCurrentIndex(1);
          return;
        }

        setCurrentIndex(nextIndex);
      }
    }
  }, [incentivizePools.length]);

  const showPagination = useMemo(() => {
    if (width > 920) {
      return false;
    } else {
      return true;
    }
  }, [width]);

  if (isIncentivizedPoolError) return null;

  return (
    <IncentivizedPoolCardList
      incentivizedPools={incentivizePoolList}
      isPoolFetched={isFetchedIncentivizedPools}
      loadMore={!!loadMore}
      onClickLoadMore={handleClickLoadMore}
      currentIndex={currentIndex}
      routeItem={routeItem}
      mobile={mobile}
      page={page}
      themeKey={themeKey}
      divRef={divRef}
      onScroll={handleScroll}
      showPagination={showPagination}
      width={width}
      isLoading={isLoadingIncentivizedPool}
    />
  );
};

export default IncentivizedPoolCardListContainer;
