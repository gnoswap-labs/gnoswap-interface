import React, { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "jotai";

import { AdenaMobileError, AdenaMobileErrorCode, WalletErrorCode } from "@adena-wallet/sdk/mobile";
import { getAdenaMobile } from "@common/clients/wallet-client/adena-mobile";
import ConnectAdenaMobileModal, {
  ConnectAdenaMobileFailure,
} from "@components/common/connect-adena-mobile-modal/ConnectAdenaMobileModal";
import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { useClearModal } from "@hooks/common/use-clear-modal";
import { useAdenaMobileState } from "@hooks/wallet/data/use-adena-mobile-state";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { useConnectWalletStatusModal } from "@hooks/wallet/ui/use-connect-status-wallet-modal";
import { WalletState } from "@states/index";

interface ConnectAdenaMobileContainerProps {
  connection: Promise<unknown>;
}

const toFailure = (error: unknown): ConnectAdenaMobileFailure | null => {
  const code = error instanceof AdenaMobileError ? error.code : null;
  switch (code) {
    // Closed here, or replaced by a newer attempt.
    case AdenaMobileErrorCode.CANCELED:
      return null;
    case WalletErrorCode.USER_REJECTED:
      return "rejected";
    case AdenaMobileErrorCode.REQUEST_EXPIRED:
      return "expired";
    default:
      return "failed";
  }
};

const ConnectAdenaMobileContainer = ({ connection: firstConnection }: ConnectAdenaMobileContainerProps) => {
  const [connection, setConnection] = useState(firstConnection);
  const [failure, setFailure] = useState<ConnectAdenaMobileFailure | null>(null);
  const { connectAdenaMobileClient, loadingConnect } = useWallet();
  const { openModal: openStatusModal } = useConnectWalletStatusModal();
  const mobileState = useAdenaMobileState();
  const clearModal = useClearModal();
  const store = useStore();
  const mounted = useRef(false);

  // Escape, the backdrop and navigation remove the modal without `close`; an approval after that must not connect.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Deferred, because StrictMode unmounts and mounts again at once.
      queueMicrotask(() => {
        if (!mounted.current) getAdenaMobile().cancelConnect();
      });
    };
  }, []);

  useEffect(() => {
    connection.then(
      () => {
        // Another wallet may have been connected meanwhile.
        const client = store.get(WalletState.client);
        if (client?.getWalletType() !== "ADENA_MOBILE" && store.get(WalletState.account) === null) {
          connectAdenaMobileClient();
        }
      },
      error => {
        console.error(error);
        setFailure(toFailure(error));
      },
    );
  }, [connection]);

  useEffect(() => {
    if (loadingConnect === "error") openStatusModal();
    else if (loadingConnect === "done") clearModal();
  }, [loadingConnect, clearModal, openStatusModal]);

  const retry = useCallback(() => {
    setFailure(null);
    setConnection(getAdenaMobile().connect({ chainId: DEFAULT_CHAIN_ID }));
  }, []);

  const close = useCallback(() => {
    getAdenaMobile().cancelConnect();
    clearModal();
  }, [clearModal]);

  return (
    <ConnectAdenaMobileModal
      pairing={mobileState?.pairing ?? null}
      failure={failure}
      openWallet={() => getAdenaMobile().openWallet()}
      retry={retry}
      close={close}
    />
  );
};

export default ConnectAdenaMobileContainer;
