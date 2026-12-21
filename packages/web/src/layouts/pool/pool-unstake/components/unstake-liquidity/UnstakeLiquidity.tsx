import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import { IconCircleExclamationMark } from "@components/common/icons/IconExclamationRound";
import IconOpenLink from "@components/common/icons/IconOpenLink";
import WarningCard from "@components/common/warning-card/WarningCard";
import { EXT_URL } from "@constants/external-url.contant";
import { PoolPositionModel } from "@models/position/pool-position-model";

import SelectLiquidity from "./select-liquidity/SelectLiquidity";
import SelectUnstakeResult from "./select-unstake-result/SelectUnstakeResult";

import { StakeWarningContentWrapper, wrapper } from "./UnstakeLiquidity.styles";

interface UnstakeLiquidityProps {
  stakedPositions: PoolPositionModel[];
  checkedList: number[];
  onCheckedItem: (checked: boolean, id: number) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  handleConfirmUnstake: () => void;
  isLoading: boolean;
  isSelectionDisabled?: boolean;
  isConfirmationDisabled?: boolean;
}

const UnstakeLiquidity: React.FC<UnstakeLiquidityProps> = ({
  stakedPositions,
  checkedList,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  handleConfirmUnstake,
  isLoading,
  isSelectionDisabled,
  isConfirmationDisabled,
}) => {
  const { t } = useTranslation();

  const selectedPositions = useMemo(() => {
    return stakedPositions.filter(position => checkedList.includes(position.id));
  }, [checkedList, stakedPositions]);

  const disabledUnstakeLiquidity = isLoading || isSelectionDisabled || isConfirmationDisabled || selectedPositions.length === 0;

  return (
    <div css={wrapper}>
      <h3 className="title">{t("UnstakePosition:title")}</h3>
      <SelectLiquidity
        stakedPositions={stakedPositions}
        checkedList={checkedList}
        onCheckedItem={onCheckedItem}
        onCheckedAll={onCheckedAll}
        checkedAll={checkedAll}
        isLoading={isLoading}
        isSelectionDisabled={isSelectionDisabled}
      />
      <SelectUnstakeResult positions={selectedPositions} />
      {selectedPositions.length > 0 && (
        <WarningCard
          title={t("UnstakePosition:warning.title")}
          icon={<IconCircleExclamationMark />}
          content={
            <StakeWarningContentWrapper>
              <p>{t("UnstakePosition:warning.content")}</p>
              <a href={EXT_URL.DOCS.WARMUP} target="_blank">
                {t("common:learnMore")}
                <IconOpenLink className="icon-link" />
              </a>
            </StakeWarningContentWrapper>
          }
        />
      )}
      <Button
        text={t(disabledUnstakeLiquidity ? "UnstakePosition:btn.selectPosi" : "UnstakePosition:title")}
        style={{
          hierarchy: ButtonHierarchy.Primary,
          fullWidth: true,
        }}
        className="button-confirm"
        disabled={disabledUnstakeLiquidity}
        onClick={handleConfirmUnstake}
      />
    </div>
  );
};

export default UnstakeLiquidity;
