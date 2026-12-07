import React from "react";
import { useTranslation } from "react-i18next";

import Button, { ButtonHierarchy } from "@components/common/button/Button";
import useCustomRouter from "@hooks/common/use-custom-router";
import { ManagedPositionStatus } from "@hooks/pool/data/use-managed-position";

interface Props {
  status: Exclude<ManagedPositionStatus, "loading" | "ready">;
  retry: () => Promise<void>;
}

const ManagedPositionError: React.FC<Props> = ({ status, retry }) => {
  const { t } = useTranslation();
  const router = useCustomRouter();
  const poolPath = router.getPoolPath();
  const message = status === "error" ? "Error:issues" : status === "not-found" ? "common:noDataFound" : "business:noPosition";

  return (
    <div role="alert" css={{ display: "flex", flexDirection: "column", gap: 16, padding: 24 }}>
      <p>{t(message)}</p>
      {status === "error" ? (
        <Button text={t("Modal:connectWallet.tryAgain")} style={{ hierarchy: ButtonHierarchy.Primary }} onClick={() => void retry()} />
      ) : (
        <Button
          text={t("Error:goBackBtn")}
          style={{ hierarchy: ButtonHierarchy.Primary }}
          onClick={() => poolPath ? router.movePageWithPoolPath("POOL", poolPath) : router.movePage("EARN")}
        />
      )}
    </div>
  );
};

export default ManagedPositionError;
