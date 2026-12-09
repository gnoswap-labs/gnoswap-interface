import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import type { ComponentProps, ReactNode } from "react";
import { initialPool } from "@models/pool/pool-model";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { PositionConverter } from "@services/converters/position";
import { DEVICE_TYPE } from "@styles/media";
import { priceToTick } from "@utils/swap-utils";

import MyDetailedPositionCard from "./MyDetailedPositionCard";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ push: jest.fn() }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({}),
}));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ width: 1200, handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/pool/data/use-pool-liquidity-segments-by-path", () => ({
  usePoolLiquiditySegmentsByPath: () => ({ liquiditySegments: [], isLoading: true }),
}));
jest.mock("@query/positions/use-get-position-rewards-by-id", () => ({
  useGetPositionRewardsById: () => ({ data: undefined, isInitialLoading: false }),
}));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));
jest.mock("@components/common/pool-graph/PoolGraph", () => ({ __esModule: true, default: () => null }));
jest.mock("./PositionHistory", () => ({ __esModule: true, default: () => null }));
jest.mock("./manage-button/ManageButton", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children, FloatingContent }: { children: ReactNode; FloatingContent?: ReactNode }) => (
    <>
      {children}
      {FloatingContent}
    </>
  ),
}));

it("shows the pool spot rate rather than the quantized current-tick rate, in either direction", () => {
  const price = 0.0000794548;
  const tokenA: TokenModel = {
    path: "a",
    type: "GRC20",
    chainId: "gno.land",
    name: "GNOT",
    symbol: "GNOT",
    displaySymbol: "GNOT",
    decimals: 6,
    logoURI: "",
    createdAt: "",
    priceID: "a",
  };
  const tokenB: TokenModel = {
    path: "b",
    type: "GRC20",
    chainId: "gno.land",
    name: "GNS",
    symbol: "GNS",
    displaySymbol: "GNS",
    decimals: 6,
    logoURI: "",
    createdAt: "",
    priceID: "b",
  };
  const position: PoolPositionModel = {
    id: Number("9007199254740993"),
    lpTokenId: "9007199254740993",
    poolPath: "a:b:3000",
    staked: false,
    owner: "",
    tickLower: -95000,
    tickUpper: -94000,
    liquidity: 0n,
    tokenABalance: "0",
    tokenBBalance: "0",
    positionUsdValue: "0",
    unclaimedFeeAAmount: "0",
    unclaimedFeeBAmount: "0",
    apr: "0",
    stakedAt: "",
    rewards: [],
    claimedRewards: [],
    closed: false,
    totalClaimedUsd: "0",
    usdValue: 0,
    tokenUri: "",
    totalDailyRewardsUsd: "0",
    stakedUsdValue: "0",
    feeTier: "FEE_3000",
    pool: {
      ...initialPool,
      poolPath: "a:b:3000",
      tokenA,
      tokenB,
      price,
      currentTick: priceToTick(price),
    },
  };

  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <MyDetailedPositionCard
          position={PositionConverter.convertPositions([position])[0]}
          isStakable={false}
          breakpoint={DEVICE_TYPE.WEB}
          loading={false}
          address=""
          isHiddenAddPosition={false}
          connected={false}
          tokenPrices={{}}
          isOwnerAddress={false}
          claim={jest.fn()}
        />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

  expect(screen.getByText("ID #9007199254740993", { selector: ".product-id" })).toBeInTheDocument();
  expect(document.getElementById("9007199254740993")).toBeInTheDocument();

  expect(screen.getByText(/1 GNOT = 0\.0000794548 GNS/)).toBeInTheDocument();
  fireEvent.click(screen.getByText(/1 GNOT = 0\.0000794548 GNS/).parentElement!.querySelector(".icon-wrapper")!);
  expect(screen.getByText(/1 GNS = 12\.58K GNOT/)).toBeInTheDocument();
});

it("keeps balances and claimable reward totals exact, including zero and missing USD values", () => {
  const tokenA: TokenModel = {
    path: "a",
    type: "GRC20",
    chainId: "gno.land",
    name: "Token A",
    symbol: "A",
    displaySymbol: "A",
    decimals: 6,
    logoURI: "",
    createdAt: "",
    priceID: "a",
  };
  const tokenB: TokenModel = { ...tokenA, path: "b", name: "Token B", symbol: "B", displaySymbol: "B", priceID: "b" };
  const reward = {
    rewardToken: { ...tokenA, rewardType: "SWAP_FEE" as const },
    totalAmount: "700000",
    claimableAmount: "700000",
    claimableUsd: "0.7",
    apr: null,
  };
  const position: PoolPositionModel = {
    id: 1,
    lpTokenId: "1",
    poolPath: "a:b:3000",
    staked: false,
    owner: "",
    tickLower: -1,
    tickUpper: 1,
    liquidity: 0n,
    tokenABalance: "9007199254740993123456",
    tokenBBalance: "0",
    positionUsdValue: "1",
    unclaimedFeeAAmount: "0",
    unclaimedFeeBAmount: "0",
    apr: "0",
    stakedAt: "",
    rewards: [reward, { ...reward, totalAmount: "100000", claimableAmount: "100000", claimableUsd: "0.1" }],
    claimedRewards: [],
    closed: false,
    totalClaimedUsd: "0",
    usdValue: 1,
    tokenUri: "",
    totalDailyRewardsUsd: "0",
    stakedUsdValue: "0",
    feeTier: "FEE_3000",
    pool: { ...initialPool, poolPath: "a:b:3000", tokenA, tokenB, price: 1, currentTick: 0 },
  };
  const card = (value: PoolPositionModel) => (
    <JotaiProvider>
      <GnoswapThemeProvider>
        <MyDetailedPositionCard
          position={PositionConverter.convertPositions([value])[0]}
          isStakable={false}
          breakpoint={DEVICE_TYPE.WEB}
          loading={false}
          address=""
          isHiddenAddPosition={false}
          connected
          tokenPrices={{ a: { usd: "1" }, b: { usd: "1" } } as unknown as ComponentProps<
            typeof MyDetailedPositionCard
          >["tokenPrices"]}
          isOwnerAddress
          claim={jest.fn()}
        />
      </GnoswapThemeProvider>
    </JotaiProvider>
  );

  const { rerender } = render(card(position));
  expect(screen.getByText(/9,007,199,254,740,993\.123456/)).toBeInTheDocument();
  expect(screen.getByText("0.8", { exact: true })).toBeInTheDocument();
  expect(screen.getByText("Pool:position.card.claimableReward.title").parentElement).toHaveTextContent("$0.8");

  rerender(card({ ...position, rewards: [{ ...reward, claimableUsd: "" }] }));
  expect(screen.getByText("Pool:position.card.claimableReward.title").parentElement).toHaveTextContent("-");
  rerender(card({ ...position, rewards: [{ ...reward, claimableUsd: "0" }] }));
  expect(screen.getByText("Pool:position.card.claimableReward.title").parentElement).toHaveTextContent("$0");
});
