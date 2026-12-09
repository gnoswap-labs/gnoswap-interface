import React from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import { PoolPositionModel } from "@models/position/pool-position-model";

import SelectLiquidityListItem from "./select-lilquidity-list-item/SelectLiquidityListItem";

import { loadingWrapper, wrapper } from "./SelectLiquidityList.styles";

interface SelectLiquidityProps {
  unstakedPositions: PoolPositionModel[];
  checkedList: string[];
  onCheckedItem: (checked: boolean, id: string) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  isEmpty: boolean;
  isLoading: boolean;
  disabled: boolean;
  isError: boolean;
  onRetry: () => void;
}

const SelectLiquidityList: React.FC<SelectLiquidityProps> = ({
  unstakedPositions,
  checkedList,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  isEmpty,
  isLoading,
  disabled,
  isError,
  onRetry,
}) => {
  const { t } = useTranslation();

  return (
    <div css={wrapper}>
      <div className="checked-all-wrap">
        <div className="wrapper-check-label">
          <input
            id="checkbox-all"
            aria-label={t("common:select", { context: "all" })}
            type="checkbox"
            checked={checkedAll}
            disabled={disabled || isLoading || isEmpty}
            onChange={e => onCheckedAll(e.target.checked)}
            autoComplete={"off"}
            spellCheck={"false"}
          />
          <label htmlFor="checkbox-all" className="select-all-label" />
          <span className="custom-label">
            {t("common:select", {
              context: "all",
            })}
          </span>
        </div>
        <span>{t("StakePosition:value")}</span>
      </div>
      <ul>
        {isLoading && (
          <div css={loadingWrapper}>
            <LoadingSpinner />
          </div>
        )}
        {isError && (
          <div role="alert" className="no-position" style={{ flexDirection: "column", gap: 12 }}>
            <span>{t("Error:issues")}</span>
            <Button text={t("Modal:connectWallet.tryAgain")} style={{ hierarchy: ButtonHierarchy.Gray }} onClick={onRetry} />
          </div>
        )}
        {!isLoading &&
          unstakedPositions
            .filter(item => item.closed === false)
            .map(position => (
              <SelectLiquidityListItem
                position={position}
                checkedList={checkedList}
                onCheckedItem={onCheckedItem}
                disabled={disabled}
                key={position.lpTokenId}
              />
            ))}
        {!isLoading && !isError && isEmpty && <div className="no-position">{t("StakePosition:noPosi")}</div>}
      </ul>
    </div>
  );
};

export default SelectLiquidityList;
