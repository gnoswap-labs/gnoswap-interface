import {
  isSortableHead,
  type SortableTableHead,
  type SortOption,
  TABLE_HEAD,
  TABLE_HEAD_MOBILE,
  type Token,
} from "@components/home/token-list/token-list.types";
import React from "react";
import TokenInfo from "@components/home/token-info/TokenInfo";
import { cx } from "@emotion/css";
import TableSkeleton from "@components/common/table-skeleton/TableSkeleton";
import { noDataText, TableHeader, MobileTableHeader, TableWrapper } from "./TokenListTable.styles";
import { TOKEN_INFO, MOBILE_TOKEN_INFO, TOKEN_TD_WIDTH, MOBILE_TOKEN_TD_WIDTH } from "@constants/skeleton.constant";
import IconTriangleArrowDown from "@components/common/icons/IconTriangleArrowDown";
import IconTriangleArrowUp from "@components/common/icons/IconTriangleArrowUp";
import { DEVICE_TYPE } from "@styles/media";
import MobileTokenInfo from "../mobile-token-info/MobileTokenInfo";
import { useTranslation } from "next-i18next";

interface TokenListTableProps {
  tokens: Token[];
  isFetched: boolean;
  sortOption?: SortOption;
  sort: (head: SortableTableHead) => void;
  breakpoint: DEVICE_TYPE;
}

const isAlignLeft = (head: TABLE_HEAD) => TABLE_HEAD.INDEX === head || TABLE_HEAD.NAME === head;

const TokenListTable: React.FC<TokenListTableProps> = ({ tokens, sortOption, sort, isFetched, breakpoint }) => {
  const { t } = useTranslation();

  const onClickTableHead = (head: TABLE_HEAD) => {
    if (isSortableHead(head)) {
      sort(head);
    }
  };

  const renderSortIcon = (head: TABLE_HEAD) => {
    if (sortOption?.key !== head) return null;
    return sortOption.direction === "asc" ? (
      <IconTriangleArrowUp className="icon asc" />
    ) : (
      <IconTriangleArrowDown className="icon desc" />
    );
  };

  return breakpoint !== DEVICE_TYPE.MOBILE ? (
    <TableWrapper className={tokens.length === 0 ? "hidden-scroll" : ""}>
      <div className="scroll-wrapper">
        <div className="token-list-head">
          {Object.values(TABLE_HEAD).map((head, idx) => (
            <TableHeader
              key={head}
              className={cx(
                idx >= 7 ? "right-padding-12" : idx >= 2 ? "right-padding-16" : idx === 1 ? "left-padding" : "",
                {
                  left: isAlignLeft(head),
                  sort: isSortableHead(head),
                },
              )}
              tdWidth={TOKEN_TD_WIDTH[idx]}
            >
              <span className={Object.keys(TABLE_HEAD)[idx].toLowerCase()} onClick={() => onClickTableHead(head)}>
                {renderSortIcon(head)}
                {t(head)}
              </span>
            </TableHeader>
          ))}
        </div>
        <div className="token-list-body">
          {isFetched && tokens.length === 0 && <div css={noDataText}>{t("Main:tokenList.emptyText")}</div>}
          {isFetched &&
            tokens.length > 0 &&
            tokens.map((item, idx) => <TokenInfo item={item} idx={idx + 1} key={item.token.path} />)}
          {!isFetched && <TableSkeleton info={TOKEN_INFO} />}
        </div>
      </div>
    </TableWrapper>
  ) : (
    <TableWrapper>
      <div className="scroll-wrapper">
        <div className="token-list-head">
          {Object.values(TABLE_HEAD_MOBILE).map((head, idx) => (
            <MobileTableHeader
              key={head}
              className={cx({
                left: isAlignLeft(head),
                sort: isSortableHead(head),
              })}
              tdWidth={MOBILE_TOKEN_TD_WIDTH[idx]}
            >
              <span
                className={Object.keys(TABLE_HEAD_MOBILE)[idx].toLowerCase()}
                onClick={() => onClickTableHead(head)}
              >
                {renderSortIcon(head)}
                {t(head)}
              </span>
            </MobileTableHeader>
          ))}
        </div>
        <div className="token-list-body">
          {isFetched && tokens.length === 0 && <div css={noDataText}>{t("Main:tokenList.emptyText")}</div>}
          {isFetched && tokens.length > 0 && tokens.map(item => <MobileTokenInfo item={item} key={item.token.path} />)}
          {!isFetched && <TableSkeleton info={MOBILE_TOKEN_INFO} />}
        </div>
      </div>
    </TableWrapper>
  );
};

export default TokenListTable;
