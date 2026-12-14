import { render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import { SwapRateAction } from "@hooks/swap/data/use-swap-handler";
import { SwapSummaryInfo } from "@models/swap/swap-summary-info";
import { SwapTokenInfo } from "@models/swap/swap-token-info";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import ConfirmSwapModal from "./ConfirmSwapModal";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

const createToken = (symbol: string): TokenModel => ({
  type: "GRC20",
  chainId: "dev.gnoswap",
  createdAt: "2023-12-08T03:57:43Z",
  name: symbol,
  path: `gno.land/r/demo/${symbol.toLowerCase()}`,
  decimals: 6,
  symbol,
  displaySymbol: symbol,
  logoURI: "",
  priceID: `gno.land/r/demo/${symbol.toLowerCase()}`,
});

const tokenA = createToken("GNOT");
const tokenB = createToken("GNS");
const swapTokenInfo: SwapTokenInfo = {
  tokenA,
  tokenB,
  tokenAAmount: "1",
  tokenBAmount: "1.898308",
  tokenABalance: "1000",
  tokenBBalance: "1000",
  tokenAUSD: 0.07,
  tokenBUSD: 38,
  tokenAUSDStr: "$0.07",
  tokenBUSDStr: "$38",
  tokenAPriceGrade: "NONE",
  tokenBPriceGrade: "NONE",
  direction: "EXACT_IN",
  slippage: 0.5,
};
const swapSummaryInfo: SwapSummaryInfo = {
  tokenA,
  tokenB,
  swapDirection: "EXACT_IN",
  swapRate: 0.526785,
  swapRateUSD: 38,
  priceImpact: 0,
  guaranteedAmount: { amount: "1.888816", currency: "GNS" },
  swapRateAction: SwapRateAction.BTOA,
  swapRate1USD: 20,
  protocolFee: "0.15%",
  routerFeeAmountRaw: "2851",
  tokenBPriceUSD: 20,
};

const renderModal = (isWrapOrUnwrap: boolean, summary: SwapSummaryInfo = swapSummaryInfo) =>
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <ConfirmSwapModal
          submitted={false}
          swapResult={null}
          title="Confirm"
          isWrapOrUnwrap={isWrapOrUnwrap}
          priceImpactStatus="NONE"
          isLoading={false}
          isRefetching={false}
          swapTokenInfo={swapTokenInfo}
          swapSummaryInfo={summary}
          estimatedAmount="1.898308"
          setSwapRateAction={jest.fn()}
          swap={jest.fn()}
          close={jest.fn()}
        />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("ConfirmSwapModal details", () => {
  it("does not render an empty detail panel for wrap or unwrap", () => {
    const { container } = renderModal(true);

    expect(screen.getByRole("button", { name: "Confirm" })).toBeInTheDocument();
    expect(container.querySelector(".gas-info")).not.toBeInTheDocument();
  });

  it("keeps transaction details for regular swaps", () => {
    const { container } = renderModal(false);

    expect(container.querySelector(".gas-info .price-impact")).toBeInTheDocument();
  });

  it("shows the router fee the quote reports, in the output token's units and price", () => {
    const { container } = renderModal(false);

    // 0.002851 GNS at $20
    expect(container.querySelector(".protocol .white-text")).toHaveTextContent("$0.05");
  });

  it("charges the router fee to the output token for an exact-out swap", () => {
    const { container } = renderModal(false, {
      ...swapSummaryInfo,
      swapDirection: "EXACT_OUT",
      tokenB: { ...tokenB, decimals: 8 },
      routerFeeAmountRaw: "12345678",
      tokenBPriceUSD: null,
    });

    expect(container.querySelector(".protocol .white-text")).toHaveTextContent("0.12345678 GNS");
  });

  it("shows a dash instead of a fee worked out from the rate when the quote has none", () => {
    const { container } = renderModal(false, { ...swapSummaryInfo, routerFeeAmountRaw: null });

    expect(container.querySelector(".protocol .white-text")).toHaveTextContent(/^-$/);
    expect(container.querySelector(".protocol")).toHaveTextContent("(0.15%)");
  });

  it("formats the exact guaranteed amount without rounding its raw digits", () => {
    renderModal(false, {
      ...swapSummaryInfo,
      guaranteedAmount: { amount: "62354110696.583154", currency: "GNS" },
    });

    expect(screen.getByText("62,354,110,696.583154 GNS")).toBeInTheDocument();
  });
});
