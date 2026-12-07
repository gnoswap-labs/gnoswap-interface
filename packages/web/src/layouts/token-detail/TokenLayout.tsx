import React from "react";
import { useTranslation } from "react-i18next";
import { wrapper } from "./TokenLayout.styles";

interface TokenLayoutProps {
  header: React.ReactNode;

  breadcrumbs: React.ReactNode;

  chart: React.ReactNode;
  info: React.ReactNode;
  description: React.ReactNode;

  /** Left out for tokens that cannot be traded. */
  swap: React.ReactNode;
  bestPools: React.ReactNode;
  trending: React.ReactNode;
  gainersAndLosers: React.ReactNode;

  footer: React.ReactNode;
}

const TokenLayout: React.FC<TokenLayoutProps> = ({
  header,

  breadcrumbs,
  chart,
  info,
  description,

  swap,
  bestPools,
  trending,
  gainersAndLosers,

  footer,
}) => {
  const { t } = useTranslation();

  return (
    <div css={wrapper}>
      {header}

      <div className="title-container">
        <div>
          <div className="title">{t("TokenDetails:title")}</div>
          <div className="breadcrumbs">{breadcrumbs}</div>
        </div>
      </div>

      <div className="main-container">
        <div className="main-section">
          <div className="chart">{chart}</div>
          {swap && <div className="swap-tablet">{swap}</div>}
          <div className="info">{info}</div>
          <div className="description">{description}</div>
        </div>
        <div className="right-section">
          {swap && <div className="swap">{swap}</div>}
          {bestPools && <div className="best-pools">{bestPools}</div>}
          <div className="trending">{trending}</div>
          <div className="gainers-losers">{gainersAndLosers}</div>
        </div>
      </div>

      {footer}
    </div>
  );
};

export default TokenLayout;
