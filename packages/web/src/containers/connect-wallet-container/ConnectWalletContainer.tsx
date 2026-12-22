import { getAdenaMobile, hasAdenaMobileSession } from "@common/clients/wallet-client/adena-mobile";
import ConnectWalletModal from "@components/common/connect-wallet-modal/ConnectWalletModal";
import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { useClearModal } from "@hooks/common/use-clear-modal";
import { useConnectAdenaMobileModal } from "@hooks/wallet/ui/use-connect-adena-mobile-modal";
import { useConnectWalletStatusModal } from "@hooks/wallet/ui/use-connect-status-wallet-modal";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useCallback, useEffect } from "react";
import useRouter from "@hooks/common/use-custom-router";

const ConnectWalletContainer = () => {
  const clearModal = useClearModal();
  const { connectAdenaClient, connectAdenaMobileClient, loadingConnect, connectAccount, walletClient } = useWallet();
  const router = useRouter();

  const { openModal } = useConnectWalletStatusModal();
  const { openModal: openMobileModal } = useConnectAdenaMobileModal();

  const close = useCallback(() => {
    clearModal();
  }, [clearModal]);

  useEffect(() => {
    if (loadingConnect === "error") {
      openModal();
    } else if (loadingConnect === "done") {
      close();
      if (router.pathname === "/earn") {
        router.push("/earn");
      }
    }
  }, [loadingConnect, close, openModal]);

  const connect = useCallback(() => {
    if (walletClient && walletClient.getWalletType() !== "ADENA_MOBILE") {
      connectAccount(walletClient);
    } else {
      const adena = connectAdenaClient();
      if (adena !== null) {
        connectAccount(adena);
      }
    }
  }, [connectAdenaClient, connectAccount, walletClient]);

  const connectMobile = useCallback(() => {
    if (hasAdenaMobileSession()) {
      connectAdenaMobileClient();
    } else {
      openMobileModal(getAdenaMobile().connect({ chainId: DEFAULT_CHAIN_ID }));
    }
  }, [connectAdenaMobileClient, openMobileModal]);

  return (
    <ConnectWalletModal
      close={close}
      connect={connect}
      connectMobile={connectMobile}
      loadingConnect={loadingConnect}
    />
  );
};

export default ConnectWalletContainer;
