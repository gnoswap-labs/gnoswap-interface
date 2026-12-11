import React from "react";
import Image from "next/image";
import { useAtomValue } from "jotai";
import { useTranslation, Trans } from "react-i18next";

import { LaunchpadState } from "@states/index";
import { useLaunchpadHandler } from "@hooks/launchpad/data/use-launchpad-handler";
import { LaunchpadPoolModel } from "@models/launchpad";
import { GNS_TOKEN } from "@common/values/token-constant";
import { ProjectRewardInfoModel } from "../../LaunchpadDetail";
import { getClaimableTime, isLaunchpadPoolDepositable } from "@utils/launchpad-get-claimable";
import { getDateUtcToLocal } from "@common/utils/date-util";
import { PROJECT_STATUS_TYPE } from "@common/values";

import { Divider } from "@components/common/divider/divider";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import { LaunchpadParticipateWrapper } from "./LaunchpadParticipate.styles";
import LaunchpadPoolTierChip from "@layouts/launchpad/components/launchpad-pool-tier-chip/LaunchpadPoolTierChip";
import DepositConditionsTooltip from "@components/common/launchpad-tooltip/deposit-conditions-tooltip/DepositConditionsTooltip";
import LaunchpadTooltip from "../common/launchpad-tooltip/LaunchpadTooltip";
import { pulseSkeletonStyle } from "@constants/skeleton.constant";
import LaunchpadDepositModal from "@components/common/launchpad-modal/launchpad-deposit-modal/LaunchpadDepositModal";
import TokenAmountInput from "@components/common/token-amount-input/TokenAmountInput";

const DEFAULT_DEPOSIT_TOKEN = GNS_TOKEN;

interface LaunchpadParticipateProps {
  poolInfo?: LaunchpadPoolModel;
  rewardInfo: ProjectRewardInfoModel;
  status: string;
  projectPath: string;
  isLoading: boolean;
  isWalletConnected: boolean;

  depositGNS: (projectPoolID: string, depositAmount: string) => void;
  refetch: () => Promise<void>;
}

const defaultStyle = {
  fullWidth: true,
  hierarchy: ButtonHierarchy.Primary,
};

const LaunchpadParticipate: React.FC<LaunchpadParticipateProps> = ({
  poolInfo,
  rewardInfo,
  status,
  projectPath,
  isLoading,
  isWalletConnected,
  depositGNS,
  refetch,
}) => {
  const { t } = useTranslation();

  // Global State
  const depositConditions = useAtomValue(LaunchpadState.depositConditions);

  const isShowConditionTooltip = useAtomValue(LaunchpadState.isShowConditionTooltip);

  // Modal: bound to the pool it was opened for, so it closes once that pool is no longer this project's
  // selected, depositable pool.
  const [depositConfirmPoolId, setDepositConfirmPoolId] = React.useState<number | null>(null);

  const {
    gnsAmountInput,
    depositButtonText,
    openConnectWallet,
    isSwitchNetwork,
    switchNetwork,
    isAvailableDeposit,
    isDepositAllowed,
    showConditionTooltip,
    hideConditionTooltip,
  } = useLaunchpadHandler();

  const claimableTimeStamp = getClaimableTime(poolInfo?.claimableThreshold, poolInfo?.startTime, poolInfo?.endTime);
  const isPoolDepositable = !!poolInfo && isLaunchpadPoolDepositable(poolInfo);
  const selectedPoolId = poolInfo?.id ?? null;
  const setIsOpenDepositConfirmModal = React.useCallback(
    (isOpen: boolean) => setDepositConfirmPoolId(isOpen ? selectedPoolId : null),
    [selectedPoolId],
  );
  const depositConfirmPool = isPoolDepositable && poolInfo?.id === depositConfirmPoolId ? poolInfo : undefined;
  const claimableTimeFormat = claimableTimeStamp ? getDateUtcToLocal(claimableTimeStamp).value : "-";

  // A confirmation for a pool that stopped being the selected, depositable pool is dropped for good, so it cannot
  // reopen if that pool comes back (e.g. after a refresh that briefly omits it).
  React.useEffect(() => {
    if (depositConfirmPoolId !== null && !depositConfirmPool) {
      setDepositConfirmPoolId(null);
    }
  }, [depositConfirmPoolId, depositConfirmPool]);

  // Initialize Page State
  React.useEffect(() => {
    if (depositConditions.length > 0) {
      showConditionTooltip();
    } else {
      hideConditionTooltip();
    }

    gnsAmountInput.changeAmount("");
  }, [showConditionTooltip, hideConditionTooltip, depositConditions.length]);

  return (
    <LaunchpadParticipateWrapper>
      <div className="participate-header">
        <div>{t("Launchpad:participate.title")}</div>
        {isShowConditionTooltip && <DepositConditionsTooltip />}
      </div>

      <TokenAmountInput
        {...gnsAmountInput}
        token={DEFAULT_DEPOSIT_TOKEN}
        connected={isWalletConnected}
        changeAmount={gnsAmountInput.changeAmount}
        changeToken={() => {}}
        integersOnly={true}
        style={{ padding: "16px 24px" }}
      />

      <Divider />

      <div className="participate-info-wrapper">
        <div className="participate-info">
          <div className="participate-info-key">{t("Launchpad:participate.col.poolTier")}</div>
          {!isLoading && (
            <div className="participate-info-value">
              {poolInfo?.poolTier ? <LaunchpadPoolTierChip poolTier={poolInfo.poolTier} /> : "-"}
            </div>
          )}
          {isLoading && <div css={pulseSkeletonStyle({ w: 103, h: 17 })} />}
        </div>
        <div className="participate-info">
          <div className="participate-info-key">
            {t("Launchpad:participate.col.rewardsClaimableOn")}{" "}
            <LaunchpadTooltip
              floatingContent={
                <Trans ns="Launchpad" i18nKey="common.tooltip.rewardsClaimableOn">
                  Rewards will be claimable after this <br />
                  time.
                </Trans>
              }
            />
          </div>
          {!isLoading && <div className="participate-info-value">{claimableTimeFormat}</div>}
          {isLoading && <div css={pulseSkeletonStyle({ w: 103, h: 17 })} />}
        </div>
        <div className="participate-info">
          <div className="participate-info-key">
            {t("Launchpad:participate.col.endDate")}{" "}
            <LaunchpadTooltip
              floatingContent={<Trans ns="Launchpad" components={{ br: <br /> }} i18nKey="common.tooltip.endDate" />}
            />
          </div>
          {!isLoading && (
            <div className="participate-info-value">
              {poolInfo?.endTime ? getDateUtcToLocal(poolInfo.endTime).value : "-"}
            </div>
          )}
          {isLoading && <div css={pulseSkeletonStyle({ w: 103, h: 17 })} />}
        </div>
        <div className="participate-info">
          <div className="participate-info-key">{t("Launchpad:participate.col.depositAmount")}</div>
          {!isLoading && (
            <div className="participate-info-value">
              <Image src="/gns.svg" width={24} height={24} alt="GNS Symbol image" />
              <span>{gnsAmountInput.amount ? gnsAmountInput.amount : "-"}</span>
            </div>
          )}
          {isLoading && <div css={pulseSkeletonStyle({ w: 103, h: 24 })} />}
        </div>
      </div>

      <div className="participate-button-wrapper">
        {isLoading ? (
          <Button style={{ ...defaultStyle, hierarchy: ButtonHierarchy.Gray }} text={t("Launchpad:common.upcoming")} />
        ) : (
          <DepositButton
            isAvailableDeposit={isAvailableDeposit}
            isSwitchNetwork={isSwitchNetwork}
            isWalletConnected={isWalletConnected}
            status={status}
            isPoolDepositable={isPoolDepositable}
            isDepositAllowed={isDepositAllowed}
            text={depositButtonText}
            openConnectWallet={openConnectWallet}
            switchNetwork={switchNetwork}
            openLaunchpadDepositAction={() => setIsOpenDepositConfirmModal(true)}
          />
        )}
      </div>

      {depositConfirmPool && (
        <LaunchpadDepositModal
          depositAmount={gnsAmountInput.amount}
          poolInfo={depositConfirmPool}
          rewardInfo={rewardInfo}
          projectPath={projectPath}
          isWalletConnected={isWalletConnected}
          refetch={refetch}
          onSubmit={depositGNS}
          setIsOpen={setIsOpenDepositConfirmModal}
        />
      )}
    </LaunchpadParticipateWrapper>
  );
};

interface DepositButtonProps {
  isWalletConnected: boolean;
  text: string;
  isSwitchNetwork: boolean;
  isAvailableDeposit: boolean;
  status: string;
  isPoolDepositable: boolean;
  isDepositAllowed: boolean;

  openConnectWallet: () => void;
  openLaunchpadDepositAction: () => void;
  switchNetwork: () => void;
}

const DepositButton: React.FC<DepositButtonProps> = ({
  isWalletConnected,
  text,
  openConnectWallet,
  isSwitchNetwork,
  status,
  isPoolDepositable,
  isDepositAllowed,
  isAvailableDeposit,
  switchNetwork,
  openLaunchpadDepositAction,
}) => {
  const { t } = useTranslation();

  if (status === PROJECT_STATUS_TYPE.ENDED) {
    return <Button text={t("Launchpad:common.ended")} style={{ ...defaultStyle, hierarchy: ButtonHierarchy.Gray }} />;
  }

  if (!isWalletConnected) {
    return <Button text={text} style={defaultStyle} onClick={openConnectWallet} />;
  }

  if (isSwitchNetwork) {
    return <Button text={text} style={defaultStyle} onClick={switchNetwork} />;
  }

  if (!isPoolDepositable) {
    return (
      <Button
        text={t("Launchpad:common.button.selectPool")}
        style={{ ...defaultStyle, hierarchy: ButtonHierarchy.Gray }}
      />
    );
  }

  if (!isAvailableDeposit) {
    return <Button text={text} style={{ ...defaultStyle, hierarchy: ButtonHierarchy.Gray }} />;
  }

  if (!isDepositAllowed) {
    return <Button text={text} style={{ ...defaultStyle, hierarchy: ButtonHierarchy.Gray }} />;
  }

  return <Button className={"button-deposit"} text={text} style={defaultStyle} onClick={openLaunchpadDepositAction} />;
};

export default LaunchpadParticipate;
