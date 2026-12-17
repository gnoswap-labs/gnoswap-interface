import { cx } from "@emotion/css";
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";

import IconTriangleArrowDown from "@components/common/icons/IconTriangleArrowDown";
import IconTriangleArrowUp from "@components/common/icons/IconTriangleArrowUp";
import TableSkeleton from "@components/common/table-skeleton/TableSkeleton";
import { POOL_INFO, POOL_INFO_MOBILE, POOL_INFO_SMALL_TABLET, POOL_INFO_TABLET } from "@constants/skeleton.constant";
import { PoolListInfo } from "@models/pool/info/pool-list-info";
import { DEVICE_TYPE } from "@styles/media";

import { PoolSortOption, SORT_SUPPORT_HEAD, TABLE_HEAD } from "../types";

import PoolInfo from "./pool-info/PoolInfo";

import { noDataText, TableColumn, TableWrapper, ToolTipContentWrapper } from "./PoolListTable.styles";
import Tooltip from "@components/common/tooltip/Tooltip";
import IconInfo from "@components/common/icons/IconInfo";

interface PoolListTableProps {
  pools: PoolListInfo[];
  isFetched: boolean;
  isError: boolean;
  onRetry: () => void;
  sortOption: PoolSortOption | undefined;
  sort: (head: TABLE_HEAD) => void;
  isSortOption: (head: TABLE_HEAD) => boolean;
  routeItem: (id: string) => void;
  themeKey: "dark" | "light";
  breakpoint: DEVICE_TYPE;
}

const PoolListTable: React.FC<PoolListTableProps> = ({
  pools,
  isFetched,
  isError,
  onRetry,
  sortOption,
  sort,
  isSortOption,
  routeItem,
  themeKey,
  breakpoint,
}) => {
  const { t } = useTranslation();

  const isAscendingOption = useCallback(
    (head: TABLE_HEAD) => {
      return sortOption?.key === head && sortOption.direction === "asc";
    },
    [sortOption],
  );

  const isDescendingOption = useCallback(
    (head: TABLE_HEAD) => {
      return sortOption?.key === head && sortOption.direction === "desc";
    },
    [sortOption],
  );

  const onClickTableHead = (head: TABLE_HEAD) => {
    if (!isSortOption(head)) {
      return;
    }
    sort(head);
  };

  const isAlignLeft = (head: TABLE_HEAD) => {
    return TABLE_HEAD.POOL_NAME === head;
  };

  const poolInfo =
    breakpoint === DEVICE_TYPE.MOBILE
      ? POOL_INFO_MOBILE
      : breakpoint === DEVICE_TYPE.TABLET_M
      ? POOL_INFO_SMALL_TABLET
      : breakpoint === DEVICE_TYPE.TABLET
      ? POOL_INFO_TABLET
      : POOL_INFO;

  return (
    <TableWrapper>
      <div className="pool-list-head">
        {Object.values(TABLE_HEAD).map((head, idx) => {
          const canSort = SORT_SUPPORT_HEAD.includes(head.label);
          const hasTooltipContent = "tooltip" in head && head.tooltip;

          return (
            <TableColumn
              key={idx}
              className={cx({
                left: isAlignLeft(head),
                sort: isSortOption(head) && canSort,
              })}
              tdWidth={poolInfo.list[idx].width}
            >
              <span
                className={cx(Object.keys(TABLE_HEAD)[idx].toLowerCase(), { hasTooltip: !!hasTooltipContent })}
                onClick={canSort ? () => onClickTableHead(head) : undefined}
              >
                {canSort && (
                  <>
                    {isAscendingOption(head) && <IconTriangleArrowUp className="icon asc" />}
                    {isDescendingOption(head) && <IconTriangleArrowDown className="icon desc" />}
                  </>
                )}
                <span>{t(head.label)}</span>
                {hasTooltipContent && (
                  <Tooltip
                    placement="top"
                    FloatingContent={<ToolTipContentWrapper>{t(head.tooltip)}</ToolTipContentWrapper>}
                  >
                    <IconInfo />
                  </Tooltip>
                )}
              </span>
            </TableColumn>
          );
        })}
      </div>
      <div className="pool-list-body">
        {isError && (
          <div css={noDataText} role="alert">
            {t("Error:issues")}{" "}
            <button type="button" onClick={onRetry}>
              {t("Pool:chart.retry")}
            </button>
          </div>
        )}
        {isFetched && !isError && pools.length === 0 && <div css={noDataText}>{t("Earn:poolList.noPool")}</div>}
        {isFetched &&
          !isError &&
          pools.length > 0 &&
          pools.map((pool, idx) => (
            <PoolInfo pool={pool} key={idx} routeItem={routeItem} themeKey={themeKey} breakpoint={breakpoint} />
          ))}
        {!isFetched && !isError && <TableSkeleton info={poolInfo} />}
      </div>
    </TableWrapper>
  );
};

export default PoolListTable;
