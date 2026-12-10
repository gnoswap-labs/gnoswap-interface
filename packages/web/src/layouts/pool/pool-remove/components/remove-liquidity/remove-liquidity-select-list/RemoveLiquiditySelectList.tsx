import React from "react";
import { useTranslation } from "react-i18next";

import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import LoadMoreButton from "@components/common/load-more-button/LoadMoreButton";
import { PoolPositionModel } from "@models/position/pool-position-model";

import RemoveLiquiditySelectListItem from "./remove-liquidity-select-list-item/RemoveLiquiditySelectListItem";

import { loadingWrapper } from "../RemoveLiquidity.styles";
import { RemoveLiquiditySelectListWrapper } from "./RemoveLiquiditySelectList.styles";

interface RemoveLiquiditySelectListProps {
  stakedPositions: PoolPositionModel[];
  stakedLoading: boolean;
  stakedError: boolean;
  stakedFetchingNextPage: boolean;
  hasMoreStaked: boolean;
  loadMoreStaked: () => void;
  retryStaked: () => void;
  retryEligible: () => void;
  retryingEligible: boolean;
  unstakedPositions: PoolPositionModel[];
  checkedIds: ReadonlySet<string>;
  onCheckedItem: (checked: boolean, id: string) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  isLoading: boolean;
  isError: boolean;
}

const RemoveLiquiditySelectList: React.FC<RemoveLiquiditySelectListProps> = ({
  stakedPositions,
  stakedLoading,
  stakedError,
  stakedFetchingNextPage,
  hasMoreStaked,
  loadMoreStaked,
  retryStaked,
  retryEligible,
  retryingEligible,
  unstakedPositions,
  checkedIds,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  isLoading,
  isError,
}) => {
  const { t } = useTranslation();

  return (
    <RemoveLiquiditySelectListWrapper>
      <div className="checked-all-wrap">
        <div className="wrapper-check-label">
          <input
            id="checkbox-all"
            type="checkbox"
            checked={checkedAll}
            disabled={isLoading || isError || unstakedPositions.length === 0}
            onChange={e => onCheckedAll(e.target.checked)}
            autoComplete={"off"}
            spellCheck={"false"}
          />
          <label htmlFor="checkbox-all" />
          <span className="custom-label">
            {t("common:select_all")} ({checkedIds.size}/{unstakedPositions.length})
          </span>
        </div>
        <span>{t("business:value")}</span>
      </div>
      <ul>
        {isError && (
          <div className="no-position" role="alert">
            {t("Error:issues")}
            {" "}<button type="button" onClick={retryEligible} disabled={retryingEligible}>{t("Pool:chart.retry")}</button>
          </div>
        )}
        {!isError && isLoading && (
          <div css={loadingWrapper}>
            <LoadingSpinner />
          </div>
        )}
        {!isError && !isLoading &&
          unstakedPositions.map(position => (
            <RemoveLiquiditySelectListItem
              position={position}
              checkedIds={checkedIds}
              onCheckedItem={onCheckedItem}
              key={position.lpTokenId}
            />
          ))}
        {!isError && !isLoading &&
          stakedPositions.map(position => (
            <RemoveLiquiditySelectListItem
              position={position}
              checkedIds={checkedIds}
              onCheckedItem={onCheckedItem}
              key={position.lpTokenId}
              disabled
            />
          ))}
        {!isError && !isLoading && stakedError && (
          <li role="alert">
            {t("Error:issues")}{" "}
            <button type="button" onClick={retryStaked}>{t("Pool:chart.retry")}</button>
          </li>
        )}
        {!isError && !isLoading && (stakedLoading || (stakedFetchingNextPage && hasMoreStaked)) && (
          <li css={loadingWrapper}><LoadingSpinner /></li>
        )}
        {!isError && !isLoading && !stakedError && !stakedFetchingNextPage && hasMoreStaked && (
          <li><LoadMoreButton show onClick={loadMoreStaked} /></li>
        )}
        {!isError && !isLoading && !stakedLoading && !stakedError && unstakedPositions.length === 0 && stakedPositions.length === 0 && (
          <div className="no-position">{t("business:noPosition")}</div>
        )}
      </ul>
    </RemoveLiquiditySelectListWrapper>
  );
};

export default RemoveLiquiditySelectList;
