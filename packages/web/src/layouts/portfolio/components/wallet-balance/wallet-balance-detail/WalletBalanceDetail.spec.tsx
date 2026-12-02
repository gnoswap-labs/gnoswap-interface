import { render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";

import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import type { PositionRewardsResponse } from "@repositories/position/response";
import { DEVICE_TYPE } from "@styles/media";

import WalletBalanceDetail, { type WalletBalanceDetailProps } from "./WalletBalanceDetail";

// Mock @adena-wallet/sdk
jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock("@query/positions/use-get-staked-positions-infinite", () => ({
  useGetStakedPositionsInfinite: () => ({ positions: [] }),
}));

jest.mock("./sateked-positions-tooltip/StakedPositinosTooltipContent", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({
    children,
    FloatingContent,
    forcedClose,
  }: {
    children: ReactNode;
    FloatingContent?: ReactNode;
    forcedClose?: boolean;
  }) => (
    <>
      {children}
      {!forcedClose && FloatingContent}
    </>
  ),
}));

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({
    getGnotPath: (token: TokenModel) => token,
  }),
}));

describe("WalletBalanceDetail Component", () => {
  const usdcToken: TokenModel = {
    path: "gno.land/r/demo/usdc",
    type: "GRC20",
    address: "",
    chainId: "test-chain",
    name: "USDC",
    symbol: "USDC",
    displaySymbol: "USDC",
    decimals: 6,
    logoURI: "",
    createdAt: "",
    priceID: "USDC",
  };

  const atomToken: TokenModel = {
    path: "gno.land/r/demo/atom",
    type: "GRC20",
    address: "",
    chainId: "test-chain",
    name: "ATOM",
    symbol: "ATOM",
    displaySymbol: "ATOM",
    decimals: 18,
    logoURI: "",
    createdAt: "",
    priceID: "ATOM",
  };

  const baseProps: WalletBalanceDetailProps = {
    balanceDetailInfo: {
      availableBalance: "324,324.34",
      stakedLP: "$2,453,251.20",
      unstakedLP: "$132,423.34",
      claimableRewards: "$1213.23",
      loadingBalance: false,
      loadingPositions: false,
      loadingRewards: false,
      totalClaimedRewards: "$1213.23",
    },
    connected: true,
    claimAll: () => {
      return;
    },
    breakpoint: DEVICE_TYPE.WEB,
    isSwitchNetwork: false,
    loadngTransactionClaim: false,
    positionRewards: null,
    positionSummary: null,
    tokens: [],
    tokenPrices: {},
  };

  const renderWalletBalanceDetail = (props: Partial<WalletBalanceDetailProps> = {}) => {
    return render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <WalletBalanceDetail {...baseProps} {...props} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
  };

  it("WalletBalanceDetail render", () => {
    renderWalletBalanceDetail();
  });

  it("applies token decimals to claimed and claimable reward popup amounts", () => {
    const positionRewards: PositionRewardsResponse = {
      claimed: {
        swapFee: [
          { tokenPath: usdcToken.path, amount: "123456789", usdValue: "10" },
          { tokenPath: atomToken.path, amount: "1230000000000000000", usdValue: "2" },
        ],
        internalReward: [],
        externalReward: [],
      },
      claimable: {
        swapFee: [],
        internalReward: [{ tokenPath: usdcToken.path, amount: "7654321", usdValue: "3" }],
        externalReward: [],
      },
      totalUsd: {
        claimed: {
          swapFee: "12",
          internalReward: "0",
          externalReward: "0",
          total: "12",
        },
        claimable: {
          swapFee: "0",
          internalReward: "3",
          externalReward: "0",
          total: "3",
        },
      },
      positionsWithSwapFee: [],
      positionsWithStakingReward: [],
    };

    renderWalletBalanceDetail({
      positionRewards,
      tokens: [usdcToken, atomToken],
    });

    expect(screen.getByText("123.456789")).toBeInTheDocument();
    expect(screen.getByText("1.23")).toBeInTheDocument();
    expect(screen.getByText("7.654321")).toBeInTheDocument();
  });

  it("retains raw reward digits in claimed and claimable tooltips", () => {
    const largeReward = { tokenPath: usdcToken.path, amount: "9007199254740993", usdValue: "9007199254740993.01" };
    renderWalletBalanceDetail({
      tokens: [usdcToken],
      positionRewards: {
        claimed: { swapFee: [largeReward], internalReward: [], externalReward: [] },
        claimable: { swapFee: [], internalReward: [largeReward], externalReward: [] },
        totalUsd: {
          claimed: { swapFee: largeReward.usdValue, internalReward: "0", externalReward: "0", total: largeReward.usdValue },
          claimable: { swapFee: "0", internalReward: largeReward.usdValue, externalReward: "0", total: largeReward.usdValue },
        },
        positionsWithSwapFee: [],
        positionsWithStakingReward: [],
      },
    });
    expect(screen.getAllByText("9,007,199,254.740993")).toHaveLength(2);
    expect(screen.getAllByText("$9,007,199,254,740,993.01")).toHaveLength(2);
  });

  it("preserves historical USD and the token row when current metadata is unavailable", () => {
    renderWalletBalanceDetail({
      balanceDetailInfo: { ...baseProps.balanceDetailInfo, totalClaimedRewards: "7" },
      positionRewards: {
        claimed: {
          swapFee: [],
          internalReward: [],
          externalReward: [{ tokenPath: "gno.land/r/demo/delisted", amount: "9000000", usdValue: "7" }],
        },
        claimable: { swapFee: [], internalReward: [], externalReward: [] },
        positionsWithSwapFee: [],
        positionsWithStakingReward: [],
        totalUsd: {
          claimed: { swapFee: "0", internalReward: "0", externalReward: "7", total: "7" },
          claimable: { swapFee: "0", internalReward: "0", externalReward: "0", total: "0" },
        },
      },
    });

    expect(screen.getByText("delisted")).toBeInTheDocument();
    expect(screen.getByText("delisted").closest(".list")).toHaveTextContent("-");
    expect(screen.getAllByText("$7")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Wallet:overral.claimAll.btn" })).toBeNull();
  });
});
