import React, { Suspense } from "react";
import { ValuesType } from "utility-types";

import ErrorBoundary from "@components/common/error-boundary/ErrorBoundary";
import useClickOutside from "@hooks/common/use-click-outside";

import LeaderboardListHeaderContainer from "../containers/leaderboard-list-header-container/LeaderboardListHeaderContainer";
import LeaderboardTableContainer from "../containers/leaderboard-table-container/LeaderboardTableContainer";
import LeaderboardTableSkeletonContainer from "../containers/leaderboard-table-skeleton-container/LeaderboardTableSkeletonContainer";

import { Wrapper } from "./LeaderboardList.styles";
import { useWindowSize } from "@hooks/common/use-window-size";

export interface TableHeadItem {
  label: string;
  tooltip?: string;
}

export const TABLE_HEAD = {
  INDEX: { label: "Leaderboard:list.column.rank" },
  USER: { label: "Leaderboard:list.column.user" },
  SWAP: {
    label: "Leaderboard:list.column.swap",
    tooltip: "Leaderboard:list.column.tooltip.swap",
  },
  STAKING: {
    label: "Leaderboard:list.column.staking",
    tooltip: "Leaderboard:list.column.tooltip.staking",
  },
  DELEGATION: {
    label: "Leaderboard:list.column.delegation",
    tooltip: "Leaderboard:list.column.tooltip.delegation",
  },
  POINTS: {
    label: "Leaderboard:list.column.points",
    tooltip: "Leaderboard:list.column.tooltip.points",
  },
} as const;

export const TABLE_HEAD_MOBILE = {
  INDEX: { label: "Leaderboard:list.column.rank" },
  USER: { label: "Leaderboard:list.column.user" },
  POINTS: {
    label: "Leaderboard:list.column.points",
    tooltip: "Leaderboard:list.column.tooltip.points",
  },
} as const;

export type TABLE_HEAD = ValuesType<typeof TABLE_HEAD>;

export default function LeaderboardList({ roundId }: { roundId?: number }) {
  const { breakpoint } = useWindowSize();

  const [keyword, setKeyword] = React.useState<string>("");
  const [{ keyword: appliedKeyword, page }, setQuery] = React.useState({ keyword: "", page: 1 });
  const movePage = (page: number) => setQuery(query => ({ ...query, page }));
  const trimmedKeyword = keyword.trim();

  React.useEffect(() => {
    if (!trimmedKeyword || trimmedKeyword === appliedKeyword) return;
    const timer = setTimeout(() => setQuery({ keyword: trimmedKeyword, page: 1 }), 300);
    return () => clearTimeout(timer);
  }, [trimmedKeyword, appliedKeyword]);
  const [isViewSearchIcon, setIsViewSearchIcon] = React.useState<boolean>(false);
  const [searchRef, isClickOutside, setIsInside] = useClickOutside();

  const handleSearch = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setKeyword(value);
    if (!value.trim()) setQuery({ keyword: "", page: 1 });
  }, []);

  const onToggleSearch = React.useCallback(() => {
    setIsViewSearchIcon(prev => !prev);
    setIsInside(true);
  }, [setIsInside]);

  React.useEffect(() => {
    if (!keyword) {
      if (isClickOutside) {
        setIsViewSearchIcon(false);
      }
    }
  }, [isClickOutside, keyword]);

  return (
    <Wrapper>
      <ErrorBoundary>
        <LeaderboardListHeaderContainer
          breakpoint={breakpoint}
          keyword={keyword}
          roundId={roundId}
          onChangeKeyword={handleSearch}
          onToggleSearch={onToggleSearch}
          searchRef={searchRef}
          isViewSearchIcon={isViewSearchIcon}
        />

        <Suspense fallback={<LeaderboardTableSkeletonContainer />}>
          <LeaderboardTableContainer roundId={roundId} keyword={appliedKeyword} page={page} movePage={movePage} />
        </Suspense>
      </ErrorBoundary>
    </Wrapper>
  );
}
