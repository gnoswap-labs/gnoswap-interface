import React from "react";

import { PoolPositionModel } from "@models/position/pool-position-model";

import SelectLiquidityList from "./select-liquidity-list/SelectLiquidityList";

import { wrapper } from "./SelectLiquidity.styles";

interface SelectLiquidityProps {
  unstakedPositions: PoolPositionModel[];
  checkedList: string[];
  onCheckedItem: (checked: boolean, id: string) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  isHiddenTitle?: boolean;
  isEmpty: boolean;
  isLoading: boolean;
  disabled: boolean;
  isError: boolean;
  onRetry: () => void;
}

const SelectLiquidity: React.FC<SelectLiquidityProps> = ({
  unstakedPositions,
  checkedList,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  isHiddenTitle = false,
  isEmpty,
  isLoading,
  disabled,
  isError,
  onRetry,
}) => {
  return (
    <section css={wrapper}>
      {!isHiddenTitle && <h5 className="section-title">2. Select Liquidity</h5>}
      <SelectLiquidityList
        unstakedPositions={unstakedPositions}
        checkedList={checkedList}
        onCheckedItem={onCheckedItem}
        onCheckedAll={onCheckedAll}
        checkedAll={checkedAll}
        isEmpty={isEmpty}
        isLoading={isLoading}
        disabled={disabled}
        isError={isError}
        onRetry={onRetry}
      />
    </section>
  );
};

export default SelectLiquidity;
