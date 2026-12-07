import IconProgressBroadcast from "@components/common/icons/IconProgressBroadcast";
import IconProgressFailure from "@components/common/icons/IconProgressFailure";
import IconProgressLoader from "@components/common/icons/IconProgressLoader";
import IconProgressSuccess from "@components/common/icons/IconProgressSuccess";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { RepositionBroadcastProgressStateWrapper } from "./RepositionBroadcastProgressState.styles";
import { useWindowSize } from "@hooks/common/use-window-size";

export type ProgressStateType =
  | "NONE"
  | "INIT"
  | "WAIT"
  | "BROADCAST"
  | "SUCCESS"
  | "FAIL"
  | "REJECTED"
  | "CONFIRMED_NO_RECEIPT"
  | "CONFIRMATION_PENDING"
  | "INSUFFICIENT_LIQUIDITY";

const loadingStates: ProgressStateType[] = ["WAIT"];
const broadCastStates: ProgressStateType[] = ["BROADCAST", "CONFIRMATION_PENDING"];
const successStates: ProgressStateType[] = ["SUCCESS", "CONFIRMED_NO_RECEIPT"];
const failStates: ProgressStateType[] = ["FAIL", "REJECTED", "INSUFFICIENT_LIQUIDITY"];

export interface RepositionBroadcastProgressStateProps {
  state: ProgressStateType;
  retry: () => void;
  exit: () => void;
}

const RepositionBroadcastProgressState: React.FC<RepositionBroadcastProgressStateProps> = ({ state, retry, exit }) => {
  const { t } = useTranslation();
  const { isMobile } = useWindowSize();

  const description: {
    text: string;
    type?: "RETRY" | "EXIT";
  } = useMemo(() => {
    switch (state) {
      case "WAIT":
        return {
          text: isMobile ? t("Reposition:repos.status.waitingConfMobile") : t("Reposition:repos.status.waitingConf"),
        };
      case "BROADCAST":
        return {
          text: isMobile ? t("Reposition:repos.status.broadcastingMobile") : t("Reposition:repos.status.broadcasting"),
        };
      case "REJECTED":
        return {
          text: t("Reposition:repos.status.rejected"),
          type: "RETRY" as const,
        };
      case "FAIL":
        return {
          text: t("Reposition:repos.status.failed"),
          type: "RETRY" as const,
        };
      case "CONFIRMED_NO_RECEIPT":
        return {
          text: t("Reposition:repos.status.swapConfirmedNoReceipt", {
            defaultValue: "Swap confirmed, but the received amount could not be read. No position was added. Your tokens remain in your wallet.",
          }),
          type: "EXIT" as const,
        };
      case "CONFIRMATION_PENDING":
        return {
          text: t("Reposition:repos.status.confirmationPending", {
            defaultValue: "Confirmation is taking longer than expected. Check the transaction status before starting again.",
          }),
          type: "EXIT" as const,
        };
      case "INSUFFICIENT_LIQUIDITY":
        return {
          text: t("Reposition:repos.status.insuffLiqui"),
          type: "EXIT" as const,
        };
      default:
        return { text: "" };
    }
  }, [state, isMobile, t]);

  return (
    <RepositionBroadcastProgressStateWrapper>
      {description.type === "RETRY" ? (
        <span className="description">
          {description.text} - <a onClick={retry}>{t("Reposition:repos.action.retry")}</a>
        </span>
      ) : description.type === "EXIT" ? (
        <span className="description">
          {description.text} - <a onClick={exit}>{t("Reposition:repos.action.exit")}</a>
        </span>
      ) : (
        <span className="description">{description.text}</span>
      )}
      <RepositionBroadcastProgressStateIcon state={state} />
    </RepositionBroadcastProgressStateWrapper>
  );
};

export default RepositionBroadcastProgressState;

/**
 * Progress State Icon Component
 */
export interface RepositionBroadcastProgressStateIconProps {
  state: ProgressStateType;
}

const RepositionBroadcastProgressStateIcon: React.FC<RepositionBroadcastProgressStateIconProps> = ({ state }) => {
  if (loadingStates.includes(state)) {
    return <IconProgressLoader className="icon-state rotate" />;
  }
  if (broadCastStates.includes(state)) {
    return <IconProgressBroadcast className="icon-state" />;
  }
  if (successStates.includes(state)) {
    return <IconProgressSuccess className="icon-state" />;
  }
  if (failStates.includes(state)) {
    return <IconProgressFailure className="icon-state" />;
  }
  return <React.Fragment />;
};
