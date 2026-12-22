import { useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import IconAlert from "@components/common/icons/IconAlert";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { usePreventScroll } from "@hooks/common/use-prevent-scroll";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useGetNotifications } from "@query/common";
import { notificationsQueryKey } from "@query/common/use-get-notifications";
import { CommonState } from "@states/index";
import { DEVICE_TYPE } from "@styles/media";
import { TransactionGroupsType } from "@models/notification";
import { NotificationConverter } from "@services/converters/notification";

import NotificationList from "./notification-list/NotificationList";

import { AlertButton, NotificationWrapper } from "./NotificationButton.styles";

const NotificationButton = ({ breakpoint }: { breakpoint: DEVICE_TYPE }) => {
  const { t } = useTranslation();
  const [toggle, setToggle] = useAtom(CommonState.headerToggle);
  const { notificationRepository } = useGnoswapContext();
  const { account, currentChainId, availNetwork } = useWallet();
  const queryClient = useQueryClient();
  const [clearStates, setClearStates] = useState<Record<string, "pending" | "error">>({});
  const address = account?.address;
  const queryKey = notificationsQueryKey(currentChainId, address);
  const scope = JSON.stringify(queryKey);
  const isClearing = clearStates[scope] === "pending";
  const [notificationHash, setNotificationHash] = useAtom(CommonState.notificationHash);
  const handleESC = () => {
    setToggle(prev => {
      if (prev.notification) {
        return { ...prev, notification: false };
      }
      return prev;
    });
  };
  useEscCloseModal(handleESC);
  usePreventScroll(toggle.notification);

  const { data: transactionGroups, isFetched } = useGetNotifications();

  const txGroups: TransactionGroupsType[] = useMemo(() => {
    return NotificationConverter.convertTransactionGroups(transactionGroups);
  }, [transactionGroups]);

  const latestHash = txGroups[0]?.txs[0]?.txHash;
  const canClear = !!address && availNetwork && !!latestHash && !isClearing;

  const handleClearAll = async () => {
    if (!address || !canClear) return;

    const removedHashes = new Set(txGroups.flatMap(group => group.txs.map(tx => tx.txHash)));
    const filters = { queryKey, exact: true };
    setClearStates(previous => ({ ...previous, [scope]: "pending" }));

    try {
      await notificationRepository.clearNotification({ address });
    } catch (error) {
      console.error("Failed to clear notifications:", error);
      setClearStates(previous => ({ ...previous, [scope]: "error" }));
      return;
    }

    try {
      notificationRepository.appendRemovedTx([...removedHashes]);
    } catch (error) {
      console.error("Failed to persist cleared notifications:", error);
    }

    await queryClient.cancelQueries(filters);
    queryClient.setQueryData<TransactionGroupsType[]>(queryKey, groups =>
      groups?.flatMap(group => {
        const txs = group.txs.filter(tx => !removedHashes.has(tx.txHash));
        return txs.length ? [{ ...group, txs }] : [];
      }),
    );
    void queryClient.invalidateQueries(filters);
    setClearStates(previous => {
      const next = { ...previous };
      delete next[scope];
      return next;
    });
  };

  const onListToggle = () => {
    setToggle(prev => ({
      ...prev,
      notification: !prev.notification,
    }));
  };

  const showIcon = !isClearing && !!latestHash && latestHash !== notificationHash;
  return (
    <NotificationWrapper>
      <AlertButton
        aria-label={t("Modal:notif.title")}
        onClick={() => {
          onListToggle();
          if (!isClearing) setNotificationHash(latestHash ?? "");
        }}
      >
        <IconAlert className="notification-icon" />
        {showIcon && isFetched ? <div className="point-unread" /> : null}
      </AlertButton>
      {toggle.notification && (
        <NotificationList
          txsGroupsInformation={isClearing ? [] : txGroups}
          canClear={canClear}
          isClearing={isClearing}
          clearFailed={clearStates[scope] === "error"}
          onListToggle={() => {
            onListToggle();
          }}
          breakpoint={breakpoint}
          onClearAll={handleClearAll}
        />
      )}
    </NotificationWrapper>
  );
};

export default NotificationButton;
