import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { type PropsWithChildren, useState } from "react";

import type { WalletType } from "@app-types/wallet.types";
import type { WalletClient } from "@common/clients/wallet-client";
import { ERROR_VALUE } from "@common/errors/adena";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { WalletState } from "@states/index";
import { showTransactionApprovalModal } from "@utils/transaction-utils";

export const push = jest.fn();
export const enqueueEvent = jest.fn();
const buildMessage = (_event: string, _status: string, data: object, txHash?: string) => ({
  ...data,
  txHash,
});
export const getMessage = jest.fn(buildMessage);
export const getWalletType = jest.fn((): WalletType => "SOCIAL_WALLET");

const walletClient = { getWalletType: () => getWalletType() } as WalletClient;

export function resetTxFlowMocks() {
  push.mockReset();
  enqueueEvent.mockReset();
  getMessage.mockReset().mockImplementation(buildMessage);
  getWalletType.mockReset().mockReturnValue("SOCIAL_WALLET");
}

export const snackbar = { useSnackbar: () => ({ clear: jest.fn() }) };
export const gnoscan = { useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) };
export const message = { useMessage: () => ({ getMessage }) };
export const eventStore = { useTransactionEventStore: () => ({ enqueueEvent }) };
export const approvalModal = {
  __esModule: true,
  default: ({ onReject }: { onReject: () => void }) => <button onClick={onReject}>Reject</button>,
};

export function walletMock(connected = false) {
  return { useWallet: () => ({ connected, account: { address: "caller" }, walletClient }) };
}

export function i18n(valueKeys: string[] = []) {
  return {
    useTranslation: () => ({ t: (key: string) => key }),
    Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, string> }) => (
      <span>{[i18nKey, ...valueKeys.map(key => values?.[key])].join(" ").trim()}</span>
    ),
  };
}

export function Providers({ children, store }: PropsWithChildren<{ store?: ReturnType<typeof createStore> }>) {
  const [walletStore] = useState(() => {
    const walletStore = store ?? createStore();
    if (!walletStore.get(WalletState.client)) walletStore.set(WalletState.client, walletClient);
    return walletStore;
  });
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Provider store={walletStore}>
        <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
      </Provider>
    </QueryClientProvider>
  );
}

export async function requestApproval() {
  const approved = await showTransactionApprovalModal({
    chain_id: "test",
    account_number: "0",
    sequence: "0",
    fee: { gas: "1", amount: [] },
    msgs: [],
    memo: "",
  });
  return { code: approved ? 0 : ERROR_VALUE.TRANSACTION_REJECTED.status };
}

export function closeResult() {
  fireEvent.click(screen.getByRole("button", { name: "common:action.close" }));
}

export function closeResultAndExpectToStay(formButton: string, keepForm: boolean, navigate = push) {
  closeResult();
  expect(navigate).not.toHaveBeenCalled();
  const form = screen.queryByRole("button", { name: formButton });
  if (keepForm) expect(form).toBeVisible();
  else expect(form).not.toBeInTheDocument();
}
