import React from "react";
import { TransactionConfirmModalWrapper } from "./TransactionConfirmModal.styles";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import IconSuccess from "@components/common/icons/IconSuccess";
import IconOpenLink from "@components/common/icons/IconOpenLink";
import IconFailed from "@components/common/icons/IconFailed";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";
import { useAdenaMobileState } from "@hooks/wallet/data/use-adena-mobile-state";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { sanitizeHtml } from "@utils/sanitize-html";
import { TransactionModal } from "@states/common";
import IconClose from "../icons/IconCancel";
import { useGnoscanUrl } from "@hooks/common/use-gnoscan-url";
import { Trans, useTranslation } from "react-i18next";

interface TransactionConfirmModalProps {
  data: TransactionModal;
  confirm: () => void;
  close: () => void;
  defaultTitle?: string;
  defaultDescription?: string;
}

const TransactionConfirmModal: React.FC<TransactionConfirmModalProps> = ({
  data,
  confirm,
  close,
  defaultTitle,
  defaultDescription,
}) => {
  useEscCloseModal(close);

  return (
    <TransactionConfirmModalWrapper className="modal-body-wrapper">
      <div className="modal-body submitted-modal">
        <div className="modal-header model-header-submitted">
          {data.status !== "loading" && (
            <div className="close-wrap" onClick={close}>
              <IconClose className="close-icon" />
            </div>
          )}
        </div>
        {data.status === "loading" && <TransactionConfirmLoading description={data.description} />}
        {data.status === "success" && <TransactionConfirmSubmitted confirm={confirm} txHash={data.txHash} />}
        {data.status === "error" && (
          <TransactionConfirmFailed
            title={data.title}
            description={data.description}
            close={close}
            defaultTitle={defaultTitle}
            defaultDescription={defaultDescription}
          />
        )}
        {data.status === "rejected" && <TransactionConfirmRejected close={close} />}
      </div>
    </TransactionConfirmModalWrapper>
  );
};

interface TransactionConfirmLoadingProps {
  description: string;
}
const TransactionConfirmLoading: React.FC<TransactionConfirmLoadingProps> = ({ description }) => {
  const { t } = useTranslation();
  // Set only when Adena Mobile is on this device: the browser may have blocked the link opened for the request.
  const walletLink = useAdenaMobileState()?.walletLink;

  return (
    <React.Fragment>
      <div className="animation">
        <LoadingSpinner />
      </div>
      <div className="transaction-state">
        <span className="submitted">{t("Modal:confirm.general.loading.title")}</span>
        <div className="swap-message" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />
        <div className="view-transaction">
          <span>{t("Modal:confirm.general.loading.desc")}</span>
        </div>
      </div>
      {walletLink && (
        <div className="close-button">
          <Button
            text={t("Modal:connectAdenaMobile.open")}
            style={{ fullWidth: true, fontType: "body7", hierarchy: ButtonHierarchy.Primary }}
            onClick={() => getAdenaMobile().openWallet()}
          />
        </div>
      )}
    </React.Fragment>
  );
};

interface TransactionConfirmSubmittedProps {
  txHash: string;
  confirm: () => void;
}
const TransactionConfirmSubmitted: React.FC<TransactionConfirmSubmittedProps> = ({ txHash, confirm }) => {
  const { t } = useTranslation();
  const { getTxUrl } = useGnoscanUrl();

  return (
    <React.Fragment>
      <div className="animation">
        <IconSuccess className="animation-logo" />
      </div>
      <div className="transaction-state">
        <span className="submitted">{t("Modal:confirm.general.submitted.title")}</span>
        <a className="view-transaction" href={getTxUrl(txHash)} target="_blank" rel="noopener noreferrer">
          <span>{t("Modal:confirm.general.submitted.viewTx")}</span>
          <div className="open-link">
            <IconOpenLink className="open-logo" />
          </div>
        </a>
      </div>
      <div className="close-button">
        <Button
          text={t("common:action.close")}
          style={{
            fullWidth: true,
            fontType: "body7",
            hierarchy: ButtonHierarchy.Primary,
          }}
          onClick={confirm}
        />
      </div>
    </React.Fragment>
  );
};

interface TransactionConfirmFailedProps {
  title: string;
  description: string;
  close: () => void;
  defaultTitle?: string;
  defaultDescription?: string;
}
const TransactionConfirmFailed: React.FC<TransactionConfirmFailedProps> = ({
  title,
  description,
  close,
  defaultTitle,
  defaultDescription,
}) => {
  const { t } = useTranslation();

  return (
    <React.Fragment>
      <div className="animation">
        <IconFailed className="animation-logo" />
      </div>
      <div className="transaction-state">
        <span className="submitted">
          {title ? t(title, { defaultValue: defaultTitle }) : t("Modal:confirm.general.failed.title")}
        </span>
        <div className="view-transaction">
          {description ? (
            <span>
              <Trans ns="Modal" i18nKey={description} defaults={defaultDescription} components={{ br: <br /> }} />
            </span>
          ) : (
            <span>
              <Trans ns="Modal" i18nKey={"Modal:confirm.general.failed.desc"} components={{ br: <br /> }} />
            </span>
          )}
        </div>
      </div>
      <div className="close-button">
        <Button
          text={t("common:action.close")}
          style={{
            fullWidth: true,
            height: 57,
            fontType: "body7",
            hierarchy: ButtonHierarchy.Primary,
          }}
          onClick={close}
        />
      </div>
    </React.Fragment>
  );
};

interface TransactionConfirmRejectedProps {
  close: () => void;
}
const TransactionConfirmRejected: React.FC<TransactionConfirmRejectedProps> = ({ close }) => {
  const { t } = useTranslation();

  return (
    <React.Fragment>
      <div className="animation">
        <IconFailed className="animation-logo" />
      </div>
      <div className="transaction-state">
        <span className="submitted">{t("Modal:confirm.general.rejected.title")}</span>
        <div className="view-transaction">
          <span>
            <Trans ns="Modal" i18nKey={"confirm.general.rejected.desc"}>
              Your transaction has been rejected.
              <br /> Please try again.
            </Trans>
          </span>
        </div>
      </div>
      <div className="close-button">
        <Button
          text={t("common:action.close")}
          style={{
            fullWidth: true,
            height: 57,
            fontType: "body7",
            hierarchy: ButtonHierarchy.Primary,
          }}
          onClick={close}
        />
      </div>
    </React.Fragment>
  );
};

export default TransactionConfirmModal;
