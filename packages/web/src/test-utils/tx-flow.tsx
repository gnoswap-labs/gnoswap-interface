import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { type PropsWithChildren, useState } from "react";

import type { WalletType } from "@app-types/wallet.types";
import type { WalletClient } from "@common/clients/wallet-client";
import { ERROR_VALUE } from "@common/errors/adena";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { WalletState } from "@states/index";

export const push = jest.fn();
export const enqueueEvent = jest.fn();
const buildMessage = (_event: string, _status: string, data: object, txHash?: string) => ({
  ...data,
  txHash,
});
export const getMessage = jest.fn(buildMessage);
export const getWalletType = jest.fn((): WalletType => "ADENA");

const walletClient = { getWalletType: () => getWalletType() } as WalletClient;

export function resetTxFlowMocks() {
  push.mockReset();
  enqueueEvent.mockReset();
  getMessage.mockReset().mockImplementation(buildMessage);
  getWalletType.mockReset().mockReturnValue("ADENA");
  settleApproval = undefined;
}

export const snackbar = { useSnackbar: () => ({ clear: jest.fn() }) };
export const gnoscan = { useGnoscanUrl: () => ({ getTxUrl: (hash: string) => hash }) };
export const message = { useMessage: () => ({ getMessage }) };
export const eventStore = { useTransactionEventStore: () => ({ enqueueEvent }) };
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

let settleApproval: (() => void) | undefined;

/** Repository mock that stays pending until {@link rejectApproval}, like an open wallet popup. */
export function requestApproval() {
  return new Promise<{ code: number }>(resolve => {
    settleApproval = () => resolve({ code: ERROR_VALUE.TRANSACTION_REJECTED.status });
  });
}

export async function rejectApproval() {
  await waitFor(() => expect(settleApproval).toBeDefined());
  await act(async () => settleApproval?.());
  settleApproval = undefined;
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
