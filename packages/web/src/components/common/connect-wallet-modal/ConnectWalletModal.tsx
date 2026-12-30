import React, { useCallback } from "react";
import { Trans, useTranslation } from "react-i18next";

import { ConnectWalletModalWrapper } from "./ConnectWalletModal.styles";
import LoadingSpinner from "../loading-spinner/LoadingSpinner";
import IconClose from "../icons/IconCancel";
import Button, { ButtonHierarchy } from "../button/Button";
import IconAdenaLogo from "@components/common/icons/defaultIcon/IconAdenaLogo";

interface Props {
  close: () => void;
  connect: () => void;
  connectMobile: () => void;
  loadingConnect: string;
}

const ConnectWalletModal: React.FC<Props> = ({ close, connect, connectMobile, loadingConnect }) => {
  const { t } = useTranslation();

  const onClickClose = useCallback(() => {
    close();
  }, [close]);

  return (
    <ConnectWalletModalWrapper>
      <div className="modal-body">
        <div className="header">
          <h6>{t("Modal:walletLogin.title")}</h6>
          <div className="close-wrap" onClick={onClickClose}>
            <IconClose className="close-icon" />
          </div>
        </div>
        <div className="content">
          <div className="wallet-buttons">
            <Button
              text="Adena Mobile"
              leftIcon={<IconAdenaLogo />}
              onClick={connectMobile}
              style={{
                hierarchy: ButtonHierarchy.Primary,
                fullWidth: true,
              }}
              className="button-connect primary"
            />

            <Button
              text={loadingConnect === "loading" || loadingConnect === "done" ? "" : "Adena Extension"}
              leftIcon={
                loadingConnect === "loading" || loadingConnect === "done" ? (
                  <LoadingSpinner className="loading-button" />
                ) : (
                  <IconAdenaLogo />
                )
              }
              onClick={connect}
              style={{
                hierarchy: ButtonHierarchy.Dark,
                fullWidth: true,
              }}
              className="button-connect dark"
            />
          </div>
        </div>
        <div className="footer">
          <Trans ns="Modal" i18nKey={"walletLogin.desc"}>
            By connecting a wallet, you agree to our
            <a href="/terms" target="_blank">
              Terms of Use
            </a>
            and consent to our
            <a href="/privacy" target="_blank">
              Privacy Policy
            </a>
            .
          </Trans>
        </div>
      </div>
    </ConnectWalletModalWrapper>
  );
};

export default ConnectWalletModal;
