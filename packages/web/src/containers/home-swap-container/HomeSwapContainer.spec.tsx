import { render, screen } from "@testing-library/react";
import { Provider } from "jotai";

import { GNOT_TOKEN } from "@common/values/token-constant";
import { SwapTokenInfo } from "@models/swap/swap-token-info";

import HomeSwapContainer from "./HomeSwapContainer";

const mockUseTokenData = jest.fn();

jest.mock("@components/home/home-swap/HomeSwap", () => ({
  __esModule: true,
  default: ({ swapTokenInfo }: { swapTokenInfo: SwapTokenInfo }) => <span>{swapTokenInfo.tokenABalance}</span>,
}));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ push: jest.fn() }) }));
jest.mock("@hooks/common/use-interval", () => ({ useInterval: jest.fn() }));
jest.mock("@hooks/common/use-slippage", () => ({ useSlippage: () => ({ slippage: 0.5 }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => mockUseTokenData() }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ connected: true, isSwitchNetwork: false }) }));
jest.mock("@query/token", () => ({ useGetTradableTokens: () => ({ data: { tokens: [] } }) }));

describe("HomeSwapContainer", () => {
  it("formats the exact native balance rather than a rounded numeric balance", () => {
    mockUseTokenData.mockReturnValue({
      tokenPrices: {},
      tokens: [],
      displayBalanceStringMap: { [GNOT_TOKEN.path]: "90071992547409.997" },
      displayBalanceMap: { [GNOT_TOKEN.priceID]: 90071992547410 },
    });

    render(<Provider><HomeSwapContainer /></Provider>);

    expect(screen.getByText("90,071,992,547,409.99")).toBeInTheDocument();
  });
});
