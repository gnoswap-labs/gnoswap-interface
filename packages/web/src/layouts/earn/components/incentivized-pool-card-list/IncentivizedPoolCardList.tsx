import React from "react";
import { useTranslation } from "react-i18next";

import Pagination from "@components/common/pagination/Pagination";
import { pulseSkeletonStyle } from "@constants/skeleton.constant";
import { IncentivizePoolCardInfoWithPriceGrade } from "@models/pool/info/pool-card-info";

import IncentivizedPoolCard from "./incentivized-pool-card/IncentivizedPoolCard";

import { IncentivizedWrapper, PoolListWrapper } from "./IncentivizedPoolCardList.styles";

export interface IncentivizedPoolCardListProps {
  incentivizedPools: IncentivizePoolCardInfoWithPriceGrade[];
  totalCount: number;
  totalPage: number;
  onPageChange: (page: number) => void;
  isPoolFetched: boolean;
  currentIndex: number;
  routeItem: (id: string) => void;
  page: number;
  themeKey: "dark" | "light";
  divRef: React.RefObject<HTMLDivElement>;
  onScroll: () => void;
  showPagination: boolean;
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

const IncentivizedPoolCardList: React.FC<IncentivizedPoolCardListProps> = ({
  incentivizedPools,
  isPoolFetched,
  currentIndex,
  totalCount,
  totalPage,
  onPageChange,
  routeItem,
  page,
  themeKey,
  divRef,
  onScroll,
  showPagination,
  isLoading,
  isError,
  onRetry,
}) => {
  const { t } = useTranslation();
  const renderPoolList = () => {
    if (isError) {
      return (
        <div role="alert">
          {t("Error:issues")}{" "}
          <button type="button" onClick={onRetry}>
            {t("Pool:chart.retry")}
          </button>
        </div>
      );
    }

    const hasData = !isLoading && incentivizedPools.length > 0;
    const showLoading = !isPoolFetched || isLoading;

    return (
      <PoolListWrapper ref={divRef} onScroll={onScroll} $loading={isLoading}>
        {hasData &&
          incentivizedPools.map((info, index) => (
            <IncentivizedPoolCard pool={info} key={index} routeItem={routeItem} themeKey={themeKey} />
          ))}
        {showLoading &&
          Array.from({ length: 8 }).map((_, index) => (
            <span
              key={index}
              className="card-skeleton"
              css={pulseSkeletonStyle({ w: "100%", h: "100%", tone: "600" })}
            />
          ))}
      </PoolListWrapper>
    );
  };

  const renderLoadMore = () => {
    return (
      <>
        {totalPage > 1 && (
          <Pagination totalPage={totalPage} currentPage={page} onPageChange={onPageChange} siblingCount={0} compact />
        )}
        {showPagination && isPoolFetched && incentivizedPools.length > 0 && !isLoading && (
          <div className="box-indicator">
            <span className="current-page">{currentIndex}</span>
            <span>/</span>
            <span>{totalCount}</span>
          </div>
        )}
      </>
    );
  };

  return (
    <IncentivizedWrapper>
      {renderPoolList()}
      {renderLoadMore()}
    </IncentivizedWrapper>
  );
};

export default IncentivizedPoolCardList;
