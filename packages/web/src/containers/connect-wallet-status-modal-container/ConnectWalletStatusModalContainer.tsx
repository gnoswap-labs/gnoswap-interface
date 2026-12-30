import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";
import ConnectWalletStatusModal from "@components/common/connect-wallet-status-modal/ConnectWalletStatusModal";
import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { useClearModal } from "@hooks/common/use-clear-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useConnectAdenaMobileModal } from "@hooks/wallet/ui/use-connect-adena-mobile-modal";
import { useCallback, useEffect, useState } from "react";

const ConnectWalletStatusModalContainer = () => {
  const clearModal = useClearModal();
  const { connectAdenaClient, loadingConnect, connectAccount, disconnectWallet, walletClient } = useWallet();
  const { openModal: openMobileModal } = useConnectAdenaMobileModal();
  // Kept from the failure: the client is gone once the session ends.
  const [isMobile] = useState(() => walletClient?.getWalletType() === "ADENA_MOBILE");

  const close = useCallback(() => {
    clearModal();
  }, [clearModal]);

  useEffect(() => {
    if (loadingConnect === "done") {
      close();
    }
  }, [loadingConnect, close]);

  const connect = useCallback(() => {
    if (isMobile) {
      // First, because disconnecting also cancels a pairing under way.
      void disconnectWallet();
      openMobileModal(getAdenaMobile().connect({ chainId: DEFAULT_CHAIN_ID }));
    } else if (walletClient) {
      connectAccount();
    } else {
      connectAdenaClient();
    }
  }, [connectAccount, connectAdenaClient, disconnectWallet, isMobile, openMobileModal, walletClient]);

  return <ConnectWalletStatusModal close={close} connect={connect} />;
};

export default ConnectWalletStatusModalContainer;
