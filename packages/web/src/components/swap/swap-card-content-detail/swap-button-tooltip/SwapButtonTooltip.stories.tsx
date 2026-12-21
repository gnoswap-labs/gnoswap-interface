import { css } from "@emotion/react";
import { SwapRateAction } from "@hooks/swap/data/use-swap-handler";
import { SwapSummaryInfo } from "@models/swap/swap-summary-info";
import type { Meta, StoryObj } from "@storybook/nextjs";
import React from "react";
import SwapButtonTooltip from "./SwapButtonTooltip";

const swapSummaryInfo: SwapSummaryInfo = {
  tokenA: {
    type: "GRC20",
    chainId: "dev.gnoswap",
    createdAt: "2023-12-08T03:57:43Z",
    name: "Foo",
    path: "gno.land/r/foo",
    decimals: 4,
    symbol: "FOO",
    displaySymbol: "FOO",
    logoURI: "https://raw.githubusercontent.com/onbloc/gno-token-resource/main/grc20/images/gno_land_r_foo.svg",
    priceID: "gno.land/r/foo",
    address: "",
  },
  tokenB: {
    type: "GRC20",
    chainId: "dev.gnoswap",
    createdAt: "2023-12-08T03:57:43Z",
    name: "Foo",
    path: "gno.land/r/foo",
    decimals: 4,
    symbol: "FOO",
    displaySymbol: "FOO",
    logoURI: "https://raw.githubusercontent.com/onbloc/gno-token-resource/main/grc20/images/gno_land_r_foo.svg",
    priceID: "gno.land/r/foo",
    address: "",
  },
  swapDirection: "EXACT_IN",
  swapRate: 1.14,
  swapRateUSD: 1.14,
  priceImpact: 0.3,
  guaranteedAmount: {
    amount: "45124",
    currency: "GNOT",
  },
  swapRateAction: SwapRateAction.ATOB,
  swapRate1USD: 1,
  protocolFee: "0.15%",
  routerFeeAmountRaw: "1500",
  tokenBPriceUSD: 1,
};

const meta = {
  title: "swap/SwapButtonTooltip",
  component: SwapButtonTooltip,
  tags: ["autodocs"],
} satisfies Meta<typeof SwapButtonTooltip>;

export default meta;
type Story = StoryObj<typeof SwapButtonTooltip>;

export const Default: Story = {
  render: (args: React.ComponentProps<typeof SwapButtonTooltip>) => (
    <div css={wrapper}>
      <div>
        <SwapButtonTooltip {...args} />
      </div>
    </div>
  ),
  args: {
    swapSummaryInfo,
  },
};

const wrapper = () => css`
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  margin-top: 200px;
`;
