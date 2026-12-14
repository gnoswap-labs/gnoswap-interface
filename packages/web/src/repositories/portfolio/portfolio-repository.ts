import { PortfolioRewardsModel, PortfolioRewardSectionType } from "@models/portfolio/portfolio-rewards-model";

export interface PortfolioRepository {
  getRewardsBySection: (
    address: string,
    section: PortfolioRewardSectionType,
    poolPath?: string,
  ) => Promise<PortfolioRewardsModel>;
}
