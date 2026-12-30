import BigNumber from "bignumber.js";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "next-i18next";

import { GNOT_TOKEN } from "@common/values/token-constant";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import IconHeaderCopy from "@components/common/icons/IconHeaderCopy";
import IconHeaderOpenLink from "@components/common/icons/IconHeaderOpenLink";
import IconHeaderExit from "@components/common/icons/IconHeaderExit";
import { useGnoscanUrl } from "@hooks/common/use-gnoscan-url";
import { AccountModel } from "@models/account/account-model";
import { ITokenResponse } from "@repositories/token";
import { makeDisplayTokenAmountString } from "@utils/token-utils";
import IconPolygon from "@components/common/icons/IconPolygon";

import { DEVICE_TYPE } from "@styles/media";
import {
  AmountInfoBox,
  CopyTooltip,
  IconButton,
  MenuHeader,
  Overlay,
  WalletConnectorMenuWrapper,
} from "./WalletConnectorMenu.styles";
import { WalletTypeState } from "src/types/wallet.types";
import RenderWalletIcon from "../RenderWalletIcon";
import { formatAddress } from "@utils/string-utils";
import WalletReferralInfo from "./wallet-referral-info/WalletReferralInfo";
import WalletReferralBanner from "./wallet-referral-info/WalletReferralBanner";
import WalletReferralGuide from "./wallet-referral-info/WalletReferralGuide";

interface IconButtonClickProps {
  copyClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  openLinkClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  themeKey: "dark" | "light";
  copied: boolean;
  onClickDisconnect: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

const IconButtonMaker: React.FC<IconButtonClickProps> = ({
  copyClick,
  openLinkClick,
  themeKey,
  copied,
  onClickDisconnect,
}) => {
  return (
    <>
      <IconButton onClick={copyClick}>
        <IconHeaderCopy className="action-icon" />
        {copied && (
          <CopyTooltip>
            <div className={`box ${themeKey}-shadow`}>
              <span>Copied!</span>
            </div>
            <IconPolygon className="polygon-icon" />
          </CopyTooltip>
        )}
      </IconButton>
      <IconButton onClick={openLinkClick}>
        <IconHeaderOpenLink className="action-icon" />
      </IconButton>
      <IconButton onClick={onClickDisconnect}>
        <IconHeaderExit className="action-icon" />
      </IconButton>
    </>
  );
};

interface WalletConnectorMenuProps {
  account: AccountModel | null;
  breakpoint: DEVICE_TYPE;
  connected: boolean;
  disconnectWallet: () => void;
  onMenuToggle: () => void;
  themeKey: "dark" | "light";
  switchNetwork: () => void;
  isSwitchNetwork: boolean;
  gnotBalance?: string | null;
  isLoadingGnotBalance?: boolean;
  gnotToken?: ITokenResponse;
  walletType: WalletTypeState;
}

const WalletConnectorMenu: React.FC<WalletConnectorMenuProps> = ({
  account,
  breakpoint,
  connected,
  disconnectWallet,
  onMenuToggle,
  themeKey,
  switchNetwork,
  isSwitchNetwork,
  gnotBalance,
  gnotToken,
  walletType,
}) => {
  const { t } = useTranslation();
  const { getAccountUrl } = useGnoscanUrl();

  const [copied, setCopied] = useState(false);
  const copyClick = async () => {
    try {
      await navigator.clipboard.writeText(account?.address || "");
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (e: unknown) {
      throw new Error(`Copy Error! ${e}`);
    }
  };
  const openLinkClick = () => {
    window.open(getAccountUrl(account?.address || ""), "_blank");
  };

  const menuRef = useRef<HTMLDivElement | null>(null);

  const balanceText = useMemo(() => {
    const display = makeDisplayTokenAmountString(gnotToken ?? GNOT_TOKEN, gnotBalance);
    return display === null ? "-" : `${BigNumber(display).decimalPlaces(6, BigNumber.ROUND_DOWN).toFormat()} GNOT`;
  }, [gnotBalance, gnotToken]);

  const onClickDisconnect = useCallback(async () => {
    await disconnectWallet();
  }, [disconnectWallet]);

  return (
    <>
      <WalletConnectorMenuWrapper ref={menuRef} width={window?.innerWidth}>
        {connected && (
          <div className="wallet-connector-container">
            <div className="button-container">
              <MenuHeader>
                <RenderWalletIcon isSwitchNetwork={isSwitchNetwork} walletType={walletType} />
                <span className="user-address">
                  {formatAddress(account?.address || "")}
                </span>
                <IconButtonMaker
                  copyClick={copyClick}
                  openLinkClick={openLinkClick}
                  themeKey={themeKey}
                  copied={copied}
                  onClickDisconnect={onClickDisconnect}
                />
              </MenuHeader>
              {isSwitchNetwork ? (
                <Button
                  text={t("HeaderFooter:switchNetwork")}
                  onClick={switchNetwork}
                  style={{
                    hierarchy: ButtonHierarchy.Primary,
                    fontType: "body9",
                    fullWidth: true,
                    height: 41,
                    justify: "center",
                  }}
                  className="switch-network"
                />
              ) : (
                <AmountInfoBox>{balanceText}</AmountInfoBox>
              )}
            </div>

            <WalletReferralInfo account={account} breakpoint={breakpoint} />

            {breakpoint !== DEVICE_TYPE.MOBILE && <WalletReferralBanner />}

            <WalletReferralGuide />
          </div>
        )}
      </WalletConnectorMenuWrapper>
      <Overlay onClick={onMenuToggle} />
    </>
  );
};

export default WalletConnectorMenu;
