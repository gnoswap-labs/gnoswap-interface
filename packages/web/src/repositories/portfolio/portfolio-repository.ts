import { PortfolioRewardsModel } from "@models/portfolio/portfolio-rewards-model";

export interface PortfolioRepository {
  getRewardsByAddress: (address: string) => Promise<PortfolioRewardsModel>;
}
