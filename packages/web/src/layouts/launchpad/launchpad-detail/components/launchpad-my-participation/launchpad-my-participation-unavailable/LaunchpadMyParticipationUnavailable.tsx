import React from "react";
import { useTranslation } from "react-i18next";

import IconLinkOff from "@components/common/icons/IconLinkOff";
import { UnavailableWrapper } from "./LaunchpadMyParticipationUnavailable.styles";

interface LaunchpadMyParticipationUnavailableProps {
  onRetry: () => void;
}

const LaunchpadMyParticipationUnavailable = ({ onRetry }: LaunchpadMyParticipationUnavailableProps) => {
  const { t } = useTranslation();

  return (
    <UnavailableWrapper role="alert">
      <div className="unavailable-icon-wrapper">
        <IconLinkOff className="unavailable-icon" />
      </div>
      <div className="unavailable-text">{t("Launchpad:myParticipation.loadFailed")}</div>
      <button type="button" className="retry-button" onClick={onRetry}>
        {t("Modal:connectWallet.tryAgain")}
      </button>
    </UnavailableWrapper>
  );
};

export default LaunchpadMyParticipationUnavailable;
