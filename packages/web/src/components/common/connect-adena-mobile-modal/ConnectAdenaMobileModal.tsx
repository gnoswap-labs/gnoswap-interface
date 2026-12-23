import React from "react";
import { useTranslation } from "react-i18next";

import type { MobilePairing } from "@adena-wallet/sdk/mobile";
import { ConnectSocialWalletModalWrapper } from "@components/common/connect-social-wallet-modal/ConnectSocialWalletModal.styles";
import { SOCIAL_WALLET_EXTERNAL_URL } from "@constants/external-url.contant";

import Button, { ButtonHierarchy } from "../button/Button";
import IconClose from "../icons/IconCancel";
import IconFailed from "../icons/IconFailed";
import LoadingSpinner from "../loading-spinner/LoadingSpinner";
import { QRCodeGenerator } from "../qr-code/QRCode";

export type ConnectAdenaMobileFailure = "rejected" | "expired" | "failed";

interface ConnectAdenaMobileModalProps {
  /** Null while the pairing is prepared and once the wallet approved it. */
  pairing: MobilePairing | null;
  failure: ConnectAdenaMobileFailure | null;
  openWallet: () => void;
  retry: () => void;
  close: () => void;
}

const QR_CODE_SIZE = 200;

const ConnectAdenaMobileModal = ({ pairing, failure, openWallet, retry, close }: ConnectAdenaMobileModalProps) => {
  const { t } = useTranslation();
  const qrPairing = !failure && pairing && !pairing.sameDevice ? pairing : null;
  const linkPairing = !failure && pairing?.sameDevice ? pairing : null;

  const visual = () => {
    if (failure) return <IconFailed />;
    if (qrPairing) {
      return (
        <div data-testid="adena-mobile-qr">
          <QRCodeGenerator text={qrPairing.uri} size={QR_CODE_SIZE} />
        </div>
      );
    }
    return <LoadingSpinner />;
  };

  const description = () => {
    if (failure) return t(`Modal:connectAdenaMobile.${failure}`);
    if (qrPairing) return t("Modal:connectAdenaMobile.scan");
    if (linkPairing) return t("Modal:connectAdenaMobile.approve");
    return t("Modal:connectAdenaMobile.preparing");
  };

  const action = () => {
    if (failure) return { text: t("Modal:connectWallet.tryAgain"), onClick: retry };
    if (linkPairing) return { text: t("Modal:connectAdenaMobile.open"), onClick: openWallet };
    return { text: t("common:action.cancel"), onClick: close };
  };

  return (
    <ConnectSocialWalletModalWrapper>
      <div className="modal-body">
        <div className="header">
          <div className="close-wrap">
            <button onClick={close} aria-label={t("common:action.close")}>
              <IconClose className="close-icon" />
            </button>
          </div>
        </div>
        <div className="content">
          <div className="loading-spinner">{visual()}</div>
          <div className="description">
            <div className="title">{t("Modal:connectAdenaMobile.title")}</div>
            <div className="text">{description()}</div>
            {(qrPairing || linkPairing) && (
              <a className="text" href={SOCIAL_WALLET_EXTERNAL_URL.ADENA_INSTALL_URL} target="_blank" rel="noopener noreferrer">
                {t("Modal:connectAdenaMobile.install")}
              </a>
            )}
          </div>
        </div>
        <div className="cancel-button">
          <Button style={{ hierarchy: ButtonHierarchy.Primary, fullWidth: true }} {...action()} />
        </div>
      </div>
    </ConnectSocialWalletModalWrapper>
  );
};

export default ConnectAdenaMobileModal;
