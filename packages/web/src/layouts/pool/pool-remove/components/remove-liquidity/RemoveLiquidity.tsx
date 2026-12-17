import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import { PoolPositionModel } from "@models/position/pool-position-model";

import RemoveLiquiditySelectList from "./remove-liquidity-select-list/RemoveLiquiditySelectList";
import RemoveLiquiditySelectResult from "./remove-liquidity-select-result/RemoveLiquiditySelectResult";

import { wrapper } from "./RemoveLiquidity.styles";

interface RemoveLiquidityProps {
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
  checkedList: string[];
  onCheckedItem: (checked: boolean, id: string) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  removeLiquidity: () => void;
  isLoading: boolean;
  isError: boolean;
}

const RemoveLiquidity: React.FC<RemoveLiquidityProps> = ({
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
  checkedList,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  removeLiquidity,
  isLoading,
  isError,
}) => {
  const { t } = useTranslation();
  const checkedIds = useMemo(() => new Set(checkedList), [checkedList]);

  const selectedPositions = useMemo(() => {
    return unstakedPositions.filter(position => checkedIds.has(position.lpTokenId));
  }, [checkedIds, unstakedPositions]);

  const disabledRemoveLiquidity = isLoading || isError || selectedPositions.length === 0;

  return (
    <div css={wrapper}>
      <h3 className="title">{t("RemovePosition:title")}</h3>
      <RemoveLiquiditySelectList
        stakedPositions={stakedPositions}
        stakedLoading={stakedLoading}
        stakedError={stakedError}
        stakedFetchingNextPage={stakedFetchingNextPage}
        hasMoreStaked={hasMoreStaked}
        loadMoreStaked={loadMoreStaked}
        retryStaked={retryStaked}
        retryEligible={retryEligible}
        retryingEligible={retryingEligible}
        unstakedPositions={unstakedPositions}
        checkedIds={checkedIds}
        onCheckedItem={onCheckedItem}
        onCheckedAll={onCheckedAll}
        checkedAll={checkedAll}
        isLoading={isLoading}
        isError={isError}
      />
      <RemoveLiquiditySelectResult positions={selectedPositions} />
      <Button
        text={t(disabledRemoveLiquidity ? "RemovePosition:btn.selectPosi" : "RemovePosition:title")}
        disabled={disabledRemoveLiquidity}
        style={{
          hierarchy: ButtonHierarchy.Primary,
          fullWidth: true,
        }}
        className="button-submit"
        onClick={removeLiquidity}
      />
    </div>
  );
};

export default RemoveLiquidity;
