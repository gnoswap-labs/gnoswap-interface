import React, { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import Pagination from "@components/common/pagination/Pagination";
import VideoGuideTrigger from "@components/common/video-guide-trigger/VideoGuideTrigger";
import { VIDEO_GUIDE_TYPES, VideoGuideType } from "@constants/video-guide.constant";
import { PoolPositionModel } from "@models/position/pool-position-model";

import SelectLiquidity from "./select-liquidity/SelectLiquidity";
import SelectStakeResult from "./select-stake-result/SelectStakeResult";

import { wrapper } from "./StakePosition.styles";

interface StakePositionProps {
  unstakedPositions: PoolPositionModel[];
  selectedPositions: PoolPositionModel[];
  checkedList: string[];
  onCheckedItem: (checked: boolean, id: string) => void;
  onCheckedAll: (checked: boolean) => void;
  checkedAll: boolean;
  submitPosition: () => void;
  isUnstake?: boolean;
  isEmpty: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isSelectingAll: boolean;
  connected: boolean;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onOpenVideoGuide: (type: VideoGuideType) => void;
}

const StakePosition: React.FC<StakePositionProps> = ({
  unstakedPositions,
  selectedPositions,
  checkedList,
  onCheckedItem,
  onCheckedAll,
  checkedAll,
  submitPosition,
  isEmpty,
  isLoading,
  isError,
  onRetry,
  isSelectingAll,
  connected,
  currentPage,
  totalPages,
  onPageChange,
  onOpenVideoGuide,
}) => {
  const { t } = useTranslation();

  const handleOpenVideoGuide = useCallback(() => {
    onOpenVideoGuide(VIDEO_GUIDE_TYPES.STAKING);
  }, [onOpenVideoGuide]);

  const isEmptyCheckList = useMemo(() => {
    return selectedPositions.length === 0 && connected;
  }, [selectedPositions.length, connected]);

  return (
    <div css={wrapper}>
      <div className="title-wrapper">
        <h3 className="title">{t("StakePosition:title")}</h3>
        <VideoGuideTrigger text={`${t("common:guide.staking.title")} ▶`} onClick={handleOpenVideoGuide} />
      </div>
      <SelectLiquidity
        unstakedPositions={unstakedPositions}
        checkedList={checkedList}
        onCheckedItem={onCheckedItem}
        onCheckedAll={onCheckedAll}
        checkedAll={checkedAll}
        isHiddenTitle
        isEmpty={isEmpty}
        isLoading={isLoading}
        disabled={isSelectingAll || !connected}
        isError={isError}
        onRetry={onRetry}
      />
      {totalPages > 1 && (
        <div className="pagination">
          <Pagination
            currentPage={currentPage}
            totalPage={totalPages}
            onPageChange={onPageChange}
            disabled={isSelectingAll}
            siblingCount={1}
            compact
          />
        </div>
      )}
      <SelectStakeResult positions={selectedPositions} isHiddenBadge />
      <Button
        className="button-stake-position"
        text={
          !connected
            ? t("common:btn.walletLogin")
            : isEmptyCheckList
            ? t("StakePosition:btn.selectPosi")
            : t("StakePosition:title")
        }
        disabled={isEmptyCheckList || isSelectingAll}
        style={{
          hierarchy: ButtonHierarchy.Primary,
          fullWidth: true,
        }}
        onClick={submitPosition}
      />
    </div>
  );
};

export default StakePosition;
