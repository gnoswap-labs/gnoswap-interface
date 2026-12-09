import { useTheme } from "@emotion/react";

import Pagination from "@components/common/pagination/Pagination";
import { useWindowSize } from "@hooks/common/use-window-size";

import { Box } from "../../components/common/common.styles";
import LeaderboardTableWrapper from "../../components/leaderboard-table-wrapper/LeaderboardTableWrapper";
import LeaderboardTableSkeletonContainer from "../leaderboard-table-skeleton-container/LeaderboardTableSkeletonContainer";
import LeaderboardTable from "@layouts/leaderboard-layout/components/leaderboard-table/LeaderboardTable";

import { useAddress } from "@hooks/common/use-address";
import { useGetLeaderboard, useGetLeaderboardByAddress } from "@query/leaderboard";

interface LeaderboardTableContainerProps {
  readonly roundId?: number;
  readonly keyword: string;
  readonly page: number;
  readonly movePage: (page: number) => void;
}

const LEADERBOARD_PAGE_SIZE = 100;

export default function LeaderboardTableContainer({ roundId, keyword, page, movePage }: LeaderboardTableContainerProps) {
  const theme = useTheme();
  const { isMobile } = useWindowSize();
  const { address: myAddress } = useAddress();

  const { data: leaderboardInfos, isLoading, isError, refetch } = useGetLeaderboard({
    roundId,
    keyword: keyword || undefined,
    limit: LEADERBOARD_PAGE_SIZE,
    page,
  });
  const { data: leaderboardMyInfo } = useGetLeaderboardByAddress(myAddress || "", roundId);
  const rankOffset = Math.max(page - 1, 0) * LEADERBOARD_PAGE_SIZE;

  if (isLoading) return <LeaderboardTableSkeletonContainer />;
  if (isError) {
    return (
      <LeaderboardTableWrapper>
        <div role="alert">
          Could not load leaderboard results. <button onClick={() => void refetch()}>Retry</button>
        </div>
      </LeaderboardTableWrapper>
    );
  }

  const { users, pageInfo: { totalPages } } = leaderboardInfos;

  return (
    <>
      <LeaderboardTableWrapper>
        {users.length === 0 ? (
          <Box
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "100%",
              height: "120px",
              color: theme.color.text04,
            }}
          >
            No users found
          </Box>
        ) : (
          <LeaderboardTable
            myAddress={myAddress}
            currentUserData={leaderboardMyInfo}
            leaderboardEntries={users}
            rankOffset={rankOffset}
          />
        )}
      </LeaderboardTableWrapper>

      {totalPages > 1 && (
        <Box style={{ marginTop: "4px" }}>
          <Pagination
            currentPage={page}
            totalPage={totalPages}
            onPageChange={movePage}
            siblingCount={isMobile ? 1 : 2}
          />
        </Box>
      )}
    </>
  );
}
