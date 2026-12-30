import React from "react";

import { isAdenaWalletType, WalletTypeState } from "src/types/wallet.types";

import IconAdenaLogo from "@components/common/icons/defaultIcon/IconAdenaLogo";
import IconFailed from "@components/common/icons/IconFailed";

interface RenderWalletIconProps {
  isSwitchNetwork: boolean;
  walletType: WalletTypeState;
}

const RenderWalletIcon = ({ isSwitchNetwork, walletType }: RenderWalletIconProps) => {
  if (isSwitchNetwork) return <IconFailed className="fail-icon render-wallet-icon" />;

  if (isAdenaWalletType(walletType.type)) return <IconAdenaLogo className="render-wallet-icon" />;

  // UI while loading wallet information
  return <div style={{ width: 16, height: 16 }} />;
};

export default React.memo(RenderWalletIcon);
