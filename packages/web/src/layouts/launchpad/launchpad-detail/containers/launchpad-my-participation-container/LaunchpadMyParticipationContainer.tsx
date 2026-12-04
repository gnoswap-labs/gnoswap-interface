import React from "react";

import { LaunchpadParticipationModel, LaunchpadPoolModel } from "@models/launchpad";
import { ProjectRewardInfoModel } from "../../LaunchpadDetail";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useLaunchpadHandler } from "@hooks/launchpad/data/use-launchpad-handler";

import LaunchpadMyParticipation from "../../components/launchpad-my-participation/LaunchpadMyParticipation";

interface LaunchpadMyParticipationContainerProps {
  poolInfos: LaunchpadPoolModel[];
  data: LaunchpadParticipationModel[];
  rewardInfo: ProjectRewardInfoModel;
  isLoading: boolean;
  isUnavailable: boolean;

  refetch: () => Promise<void>;
  onRetry: () => void;
}

const LaunchpadMyParticipationContainer = ({
  poolInfos,
  data,
  rewardInfo,
  isLoading,
  isUnavailable,
  refetch,
  onRetry,
}: LaunchpadMyParticipationContainerProps) => {
  const { connected, isSwitchNetwork } = useWallet();
  const { claimAll } = useLaunchpadHandler();

  return (
    <LaunchpadMyParticipation
      poolInfos={poolInfos}
      data={data}
      rewardInfo={rewardInfo}
      isWalletConnected={connected}
      isLoading={isLoading}
      isUnavailable={isUnavailable}
      refetch={refetch}
      onRetry={onRetry}
      isSwitchNetwork={isSwitchNetwork}
      claimAll={(...params) => claimAll(...params, refetch)}
    />
  );
};

export default LaunchpadMyParticipationContainer;
