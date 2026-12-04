import type { Meta, StoryObj } from "@storybook/nextjs";
import { fn } from "@storybook/test";
import { InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import type { PositionModel } from "@models/position/position-model";
import { QUERY_KEY } from "@query/query-keys";
import { STAKED_POSITIONS_PAGE_SIZE } from "@query/positions/use-get-staked-positions-infinite";
import { GnoswapContext } from "@providers/gnoswap-service-provider/GnoswapServiceProvider";
import { SocialWalletContext } from "@providers/social-wallet-provider/SocialWalletProvider";
import { DEVICE_TYPE } from "@styles/media";

import WalletBalanceDetail from "./WalletBalanceDetail";

const stakedPosition = (lpTokenId: string, stakedUsdValue: string, stakedAt: string) =>
  ({ lpTokenId, staked: true, closed: false, stakedUsdValue, stakedAt, tokenUri: "" } as PositionModel);

const POSITIONS = [
  stakedPosition("1042", "70.25", "2026-11-20T09:30:00Z"),
  stakedPosition("987", "35.5", "2026-10-02T14:05:00Z"),
  stakedPosition("655", "14.25", "2026-08-15T21:47:00Z"),
];

// Offline: no service is contacted. The wallet is disconnected inside the hooks, so the
// staked-positions query is disabled and serves the cache entry seeded here.
function OfflineWalletServices({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient();
    const data: InfiniteData<{ positions: PositionModel[]; totalCount: number }> = {
      pages: [{ positions: POSITIONS, totalCount: POSITIONS.length }],
      pageParams: [1],
    };
    client.setQueryData(
      [QUERY_KEY.positions, DEFAULT_CHAIN_ID, "", "staked-infinite", "", true, false, STAKED_POSITIONS_PAGE_SIZE],
      data,
    );
    return client;
  });
  return (
    <QueryClientProvider client={queryClient}>
      <GnoswapContext.Provider value={{} as NonNullable<React.ContextType<typeof GnoswapContext>>}>
        <SocialWalletContext.Provider value={{} as NonNullable<React.ContextType<typeof SocialWalletContext>>}>
          {children}
        </SocialWalletContext.Provider>
      </GnoswapContext.Provider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "wallet/WalletBalance/WalletBalanceDetail",
  component: WalletBalanceDetail,
  tags: ["autodocs"],
  args: { tokens: [], tokenPrices: {}, positionRewards: null, isSwitchNetwork: false, loadngTransactionClaim: false },
  decorators: [
    function WithOfflineWalletServices(Story) {
      return (
        <OfflineWalletServices>
          <Story />
        </OfflineWalletServices>
      );
    },
  ],
} satisfies Meta<typeof WalletBalanceDetail>;

export default meta;
type Story = StoryObj<typeof WalletBalanceDetail>;

export const Default = {
  args: {
    balanceDetailInfo: {
      availableBalance: "$1.10",
      stakedBalance: "$1.20",
      stakedGns: "0",
      unstakedLP: "$1.30",
      claimableRewards: "$1.40",
      loadingBalance: false,
      loadingPositions: false,
      loadingRewards: false,
      totalClaimedRewards: "$1.50",
    },
    connected: true,
    positionSummary: { stakedUsd: "1.20", unstakedUsd: "1.30", stakedCount: 1, unstakedCount: 1 },
    claimAll: fn(),
    breakpoint: DEVICE_TYPE.WEB,
  },
} satisfies Story;

export const WithStakedGns: Story = {
  args: {
    ...Default.args,
    balanceDetailInfo: {
      ...Default.args.balanceDetailInfo,
      stakedBalance: "170",
      stakedGns: "50",
      stakedXgnsAmount: "1234567.123456",
    },
    positionSummary: { stakedUsd: "120", unstakedUsd: "30", stakedCount: 3, unstakedCount: 1 },
  },
};
