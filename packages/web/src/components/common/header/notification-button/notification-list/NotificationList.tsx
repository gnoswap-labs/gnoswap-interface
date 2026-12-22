import React, { useRef } from "react";
import { useTranslation } from "react-i18next";

import { TransactionGroupsType } from "@models/notification";
import { DEVICE_TYPE } from "@styles/media";

import NotificationItem from "./NotificationItem";

import {
  ClearButton,
  NoDataText,
  NotificationHeader,
  NotificationListWrapper,
  Overlay,
} from "./NotificationList.styles";

interface NotificationListProps {
  txsGroupsInformation: TransactionGroupsType[];
  onClearAll: () => void;
  canClear: boolean;
  isClearing: boolean;
  clearFailed: boolean;
  onListToggle: () => void;
  breakpoint: DEVICE_TYPE;
}

const NotificationList: React.FC<NotificationListProps> = ({
  txsGroupsInformation,
  onListToggle,
  breakpoint,
  onClearAll,
  canClear,
  isClearing,
  clearFailed,
}) => {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement | null>(null);

  return (
    <>
      <NotificationListWrapper
        emptyData={txsGroupsInformation.length === 0}
        aria-busy={isClearing}
        ref={listRef}
        width={window?.innerWidth}
      >
        <NotificationHeader>
          <span className="notification-title">{t("Modal:notif.title")}</span>
          <ClearButton type="button" onClick={onClearAll} disabled={!canClear}>
            {t("Modal:notif.clear")}
          </ClearButton>
        </NotificationHeader>
        {clearFailed && <NoDataText role="alert">{t("Modal:notif.clearFailed")}</NoDataText>}
        {txsGroupsInformation.length > 0 ? (
          <div className="list-container">
            <div className="list-content">
              {txsGroupsInformation.map(groups => (
                <NotificationItem key={groups.type} groups={groups} breakpoint={breakpoint} />
              ))}
            </div>
          </div>
        ) : (
          <NoDataText role="status">{t(isClearing ? "Modal:notif.clearing" : "Modal:notif.empty")}</NoDataText>
        )}
      </NotificationListWrapper>
      <Overlay onClick={onListToggle} />
    </>
  );
};

export default NotificationList;
