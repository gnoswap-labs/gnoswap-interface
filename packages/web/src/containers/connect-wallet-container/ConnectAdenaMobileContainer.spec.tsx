import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { AdenaMobileError } from "@adena-wallet/sdk/mobile";
import { WalletClient } from "@common/clients/wallet-client";
import { AccountModel } from "@models/account/account-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { WalletState } from "@states/index";
import { createDeferred } from "@test/deferred";

import ConnectAdenaMobileContainer from "./ConnectAdenaMobileContainer";

const mockMobile = { connect: jest.fn(), cancelConnect: jest.fn(), openWallet: jest.fn() };
const mockConnectClient = jest.fn();
const mockClear = jest.fn();
let mockPairing: { uri: string; expiresAt: number; sameDevice: boolean } | null;

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({ getAdenaMobile: () => mockMobile }));
jest.mock("@hooks/wallet/data/use-adena-mobile-state", () => ({
  useAdenaMobileState: () => ({ pairing: mockPairing }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connectAdenaMobileClient: mockConnectClient, loadingConnect: "initial" }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => mockClear }));
jest.mock("@hooks/wallet/ui/use-connect-status-wallet-modal", () => ({
  useConnectWalletStatusModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const setup = (connection: Promise<unknown>, store = createStore()) => {
  const { unmount } = render(
    <React.StrictMode>
      <Provider store={store}>
        <GnoswapThemeProvider>
          <ConnectAdenaMobileContainer connection={connection} />
        </GnoswapThemeProvider>
      </Provider>
    </React.StrictMode>,
  );
  return { store, unmount };
};

describe("ConnectAdenaMobileContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockPairing = { uri: "adena://pair?v=1", expiresAt: 1, sameDevice: false };
  });
  afterEach(() => jest.restoreAllMocks());

  it("shows a QR code on a computer and cancels the pairing on close", () => {
    setup(new Promise(() => {}));
    expect(screen.getByTestId("adena-mobile-qr").querySelector("svg")).not.toBeNull();
    expect(mockMobile.cancelConnect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("common:action.cancel"));
    expect(mockMobile.cancelConnect).toHaveBeenCalledTimes(1);
    expect(mockClear).toHaveBeenCalledTimes(1);
  });

  it("cancels the pairing when the modal is removed without its close button", async () => {
    const { unmount } = setup(new Promise(() => {}));
    await act(async () => {});
    expect(mockMobile.cancelConnect).not.toHaveBeenCalled();

    unmount();
    await act(async () => {});
    expect(mockMobile.cancelConnect).toHaveBeenCalledTimes(1);
  });

  it("offers to open the wallet on the phone that has it", () => {
    mockPairing = { ...mockPairing!, sameDevice: true };
    setup(new Promise(() => {}));
    expect(screen.queryByTestId("adena-mobile-qr")).toBeNull();

    fireEvent.click(screen.getByText("Modal:connectAdenaMobile.open"));
    expect(mockMobile.openWallet).toHaveBeenCalledTimes(1);
  });

  it("uses the session once the wallet approved", async () => {
    const approval = createDeferred<void>();
    setup(approval.promise);
    expect(mockConnectClient).not.toHaveBeenCalled();

    await act(async () => approval.resolve());
    expect(mockConnectClient).toHaveBeenCalled();
  });

  it("does not take over from a wallet connected meanwhile", async () => {
    const approval = createDeferred<void>();
    const { store } = setup(approval.promise);
    store.set(WalletState.client, { getWalletType: () => "ADENA" } as WalletClient);
    store.set(WalletState.account, { address: "g1extension" } as AccountModel);

    await act(async () => approval.resolve());
    expect(mockConnectClient).not.toHaveBeenCalled();
  });

  it("explains a failure and tries again", async () => {
    mockMobile.connect.mockResolvedValue(undefined);
    setup(Promise.reject(new AdenaMobileError("USER_REJECTED", "no")));
    await waitFor(() => expect(screen.getByText("Modal:connectAdenaMobile.rejected")).toBeInTheDocument());

    await act(async () => fireEvent.click(screen.getByText("Modal:connectWallet.tryAgain")));
    expect(mockMobile.connect).toHaveBeenCalledTimes(1);
    expect(mockConnectClient).toHaveBeenCalled();
  });
});
