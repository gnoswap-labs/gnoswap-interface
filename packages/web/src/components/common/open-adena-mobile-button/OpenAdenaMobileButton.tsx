import { useTranslation } from "react-i18next";

import type { MobileState } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import { ButtonStyleProps } from "@components/common/button/Button.styles";
import { useAdenaMobileState } from "@hooks/wallet/data/use-adena-mobile-state";

interface OpenAdenaMobileButtonProps {
  method: MobileState["requests"][number]["method"];
  className?: string;
  style?: ButtonStyleProps;
}

/**
 * Opens Adena on this device for a request of `method` it has not answered: the browser may have blocked the link the
 * SDK opened for it. Renders nothing otherwise.
 */
const OpenAdenaMobileButton = ({ method, className, style }: OpenAdenaMobileButtonProps) => {
  const { t } = useTranslation();
  const state = useAdenaMobileState();
  const isWaiting = !!state?.walletLink && state.requests.some(request => request.method === method && request.sent);

  if (!isWaiting) return null;

  return (
    <div className={className}>
      <Button
        text={t("Modal:connectAdenaMobile.open")}
        style={{ fullWidth: true, fontType: "body7", hierarchy: ButtonHierarchy.Primary, ...style }}
        onClick={() => getAdenaMobile().openWallet()}
      />
    </div>
  );
};

export default OpenAdenaMobileButton;
