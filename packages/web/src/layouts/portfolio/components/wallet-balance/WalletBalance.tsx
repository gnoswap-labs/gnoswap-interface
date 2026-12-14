import React from "react";

import type { PortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type { PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";
import { TokenModel } from "@models/token/token-model";
import { TokenPriceModel } from "@models/token/token-price-model";
import { PositionSummaryResponse } from "@repositories/position/response";
import { DEVICE_TYPE } from "@styles/media";

import WalletBalanceDetail, { BalanceDetailInfo } from "./wallet-balance-detail/WalletBalanceDetail";
import { BalanceSummaryInfo } from "./wallet-balance-summary/wallet-balance-summary-info/WalletBalanceSummaryInfo";
import WalletBalanceSummary from "./wallet-balance-summary/WalletBalanceSummary";

import { WalletBalanceWrapper } from "./WalletBalance.styles";
import { WalletTypeState } from "src/types/wallet.types";

interface WalletBalanceProps {
  connected: boolean;
  balanceSummaryInfo: BalanceSummaryInfo;
  balanceDetailInfo: BalanceDetailInfo;
  isSwitchNetwork: boolean;
  portfolioRewards: PortfolioRewardsModel | null;
  claimControls: PortfolioRewardClaimControls;
  positionSummary: PositionSummaryResponse | null;
  tokens: TokenModel[];
  tokenPrices: Record<string, TokenPriceModel>;
  walletType: WalletTypeState;

  deposit: () => void;
  withdraw: () => void;
  claimAll: () => void;
  breakpoint: DEVICE_TYPE;
}

const WalletBalance: React.FC<WalletBalanceProps> = ({
  connected,
  balanceSummaryInfo,
  balanceDetailInfo,
  deposit,
  withdraw,
  claimAll,
  breakpoint,
  isSwitchNetwork,
  portfolioRewards,
  claimControls,
  positionSummary,
  tokens,
  tokenPrices,
  walletType,
}) => {
  return (
    <WalletBalanceWrapper>
      <WalletBalanceSummary
        connected={connected}
        balanceSummaryInfo={balanceSummaryInfo}
        deposit={deposit}
        withdraw={withdraw}
        breakpoint={breakpoint}
        isSwitchNetwork={isSwitchNetwork}
        walletType={walletType}
      />
      <WalletBalanceDetail
        connected={connected}
        balanceDetailInfo={balanceDetailInfo}
        claimAll={claimAll}
        claimControls={claimControls}
        breakpoint={breakpoint}
        isSwitchNetwork={isSwitchNetwork}
        portfolioRewards={portfolioRewards}
        positionSummary={positionSummary}
        tokens={tokens}
        tokenPrices={tokenPrices}
      />
    </WalletBalanceWrapper>
  );
};

export default WalletBalance;
