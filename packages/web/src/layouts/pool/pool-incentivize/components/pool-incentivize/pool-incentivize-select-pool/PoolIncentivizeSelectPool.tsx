import React, { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import IconArrowDown from "@components/common/icons/IconArrowDown";
import IconArrowUp from "@components/common/icons/IconArrowUp";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import Pagination from "@components/common/pagination/Pagination";
import SearchInput from "@components/common/search-input/SearchInput";
import useModalCloseEvent from "@hooks/common/use-modal-close-event";
import { PoolSelectItemInfo } from "@models/pool/info/pool-select-item-info";

import PoolIncentivizeSelectPoolItem from "./pool-incentivize-select-pool-item/PoolIncentivizeSelectPoolItem";

import { PoolIncentivizeSelectPoolBox, PoolIncentivizeSelectPoolWrapper } from "./PoolIncentivizeSelectPool.styles";

export interface PoolSelectorPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  search: string;
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  onSearchChange: (search: string) => void;
  onPageChange: (page: number) => void;
  onOpenChange: (open: boolean) => void;
}

export interface PoolIncentivizeSelectPoolProps {
  selectedPool: PoolSelectItemInfo | null;
  pools: PoolSelectItemInfo[];
  select: (poolId: string) => void;
  isDisabled?: boolean;
  pagination?: PoolSelectorPagination;
}

const PoolIncentivizeSelectPool: React.FC<PoolIncentivizeSelectPoolProps> = ({
  selectedPool,
  pools,
  select,
  isDisabled,
  pagination,
}) => {
  const { t } = useTranslation();

  const [openedSelector, setOpenedSelector] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    setOpenedSelector(false);
    pagination?.onOpenChange(false);
  }, [pagination]);

  useModalCloseEvent(modalRef, closeModal);

  const toggleSelector = useCallback(() => {
    const next = !openedSelector;
    setOpenedSelector(next);
    pagination?.onOpenChange(next);
  }, [openedSelector, pagination]);

  const selectPoolItem = useCallback(
    (poolId: string) => {
      select(poolId);
      closeModal();
    },
    [select, closeModal],
  );

  const onChangeKeyword = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      pagination?.onSearchChange(event.target.value);
    },
    [pagination],
  );

  return (
    <PoolIncentivizeSelectPoolWrapper isDisabled={isDisabled}>
      <h5>{t("IncentivizePool:incentiPool.form.pool.label")}</h5>
      <div className="pool-select-wrapper" onClick={toggleSelector}>
        <PoolIncentivizeSelectPoolItem poolSelectItem={selectedPool} visibleLiquidity={false} select={toggleSelector} />
        {!isDisabled && (
          <div className="icon-wrapper">
            {openedSelector ? <IconArrowUp className="icon-arrow" /> : <IconArrowDown className="icon-arrow" />}
          </div>
        )}

        <PoolIncentivizeSelectPoolBox
          ref={modalRef}
          className={openedSelector ? "open" : ""}
          onClick={e => e.stopPropagation()}
        >
          <div className="search-wrapper" onClick={e => e.stopPropagation()}>
            <SearchInput
              onChange={onChangeKeyword}
              value={pagination?.search}
              placeholder={t("IncentivizePool:incentiPool.form.pool.searchPlaceHolder")}
            />
          </div>
          <div className="pool-list-wrapper">
            <div className="pool-list-headrer">
              <span className="total-info">{t("IncentivizePool:incentiPool.form.pool.col.pools")}</span>
              <span className="liquidity-info"> {t("IncentivizePool:incentiPool.form.pool.col.tvl")}</span>
            </div>
            <div className="pool-list-content">
              {pagination?.isLoading ? (
                <LoadingSpinner className="pool-loading" size="MEDIUM" />
              ) : pagination?.isError ? (
                <div role="alert">
                  {t("Error:issues")}{" "}
                  <button type="button" onClick={pagination.onRetry}>
                    {t("Pool:chart.retry")}
                  </button>
                </div>
              ) : (
                pools.map(pool => (
                  <PoolIncentivizeSelectPoolItem
                    key={pool.poolId}
                    poolSelectItem={pool}
                    visibleLiquidity={true}
                    select={selectPoolItem}
                  />
                ))
              )}
            </div>
            {pagination && pagination.totalCount > pagination.pageSize && (
              <Pagination
                totalPage={Math.ceil(pagination.totalCount / pagination.pageSize)}
                currentPage={pagination.page}
                onPageChange={pagination.onPageChange}
                siblingCount={0}
                compact
              />
            )}
          </div>
        </PoolIncentivizeSelectPoolBox>
      </div>
    </PoolIncentivizeSelectPoolWrapper>
  );
};

export default PoolIncentivizeSelectPool;
