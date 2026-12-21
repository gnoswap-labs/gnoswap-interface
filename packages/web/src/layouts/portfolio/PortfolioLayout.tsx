import React from "react";
import { useTranslation } from "react-i18next";
import { getCanScrollUpId } from "@constants/common.constant";
import { PortfolioLayoutWrapper } from "./PortfolioLayout.styles";

interface PortfolioProps {
  header: React.ReactNode;
  balance: React.ReactNode;
  assets: React.ReactNode;
  positions: React.ReactNode;
  footer: React.ReactNode;
}

const Portfolio: React.FC<PortfolioProps> = ({ header, balance, assets, positions, footer }) => {
  const { t } = useTranslation();

  return (
    <PortfolioLayoutWrapper>
      {header}
      <section className="wallet-summary-section">
        <div className="summary-container">
          <h3 className="title-wrapper">{t("business:pageHeader.wallet")}</h3>
          <div className="balance-container">{balance}</div>
        </div>
      </section>
      <div className="background-wrapper" id={getCanScrollUpId("asset-list")}>
        <div className="background"></div>
        <section className="wallet-detail-section">
          <div className="detail-container">
            <div className="assets">{assets}</div>
            <div className="positions">{positions}</div>
          </div>
        </section>
      </div>
      {footer}
    </PortfolioLayoutWrapper>
  );
};

export default Portfolio;
