import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import ConnectWalletStatusModalContainer from "./ConnectWalletStatusModalContainer";

const mockCalls: string[] = [];
const mockConnection = Promise.resolve();
const mockOpenMobileModal = jest.fn();
let mockWalletType: string | null;

jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  getAdenaMobile: () => ({
    connect: () => {
      mockCalls.push("pair");
      return mockConnection;
    },
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({
    walletClient: mockWalletType && { getWalletType: () => mockWalletType },
    loadingConnect: "error",
    connectAccount: () => mockCalls.push("connectAccount"),
    connectAdenaClient: () => mockCalls.push("connectAdenaClient"),
    disconnectWallet: async () => mockCalls.push("disconnect"),
  }),
}));
jest.mock("@hooks/wallet/ui/use-connect-adena-mobile-modal", () => ({
  useConnectAdenaMobileModal: () => ({ openModal: mockOpenMobileModal }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const tree = () => (
  <GnoswapThemeProvider>
    <ConnectWalletStatusModalContainer />
  </GnoswapThemeProvider>
);
const tryAgain = () => fireEvent.click(screen.getByText("Modal:connectWallet.tryAgain"));

describe("ConnectWalletStatusModalContainer", () => {
  beforeEach(() => {
    mockCalls.length = 0;
    mockOpenMobileModal.mockClear();
  });

  it("replaces the Adena Mobile session with a new pairing", () => {
    mockWalletType = "ADENA_MOBILE";
    render(tree());
    tryAgain();

    expect(mockCalls).toEqual(["disconnect", "pair"]);
    expect(mockOpenMobileModal).toHaveBeenCalledWith(mockConnection);
  });

  it("still pairs Adena Mobile when its session ended while the failure was shown", () => {
    mockWalletType = "ADENA_MOBILE";
    const { rerender } = render(tree());
    mockWalletType = null;
    rerender(tree());
    tryAgain();

    expect(mockCalls).toEqual(["disconnect", "pair"]);
  });

  it.each([
    ["ADENA", "connectAccount"],
    [null, "connectAdenaClient"],
  ])("retries the extension with wallet type %s", (walletType, call) => {
    mockWalletType = walletType;
    render(tree());
    tryAgain();

    expect(mockCalls).toEqual([call]);
    expect(mockOpenMobileModal).not.toHaveBeenCalled();
  });
});
