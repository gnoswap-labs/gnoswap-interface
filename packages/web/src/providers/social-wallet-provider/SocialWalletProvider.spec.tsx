import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React, { useContext } from "react";

import { WalletClient } from "@common/clients/wallet-client";
import { GNOSWAP_WALLET_TYPE_KEY } from "@states/common";
import { WalletState } from "@states/index";

import { SocialWalletContext, SocialWalletProvider } from "./SocialWalletProvider";

const mockCreate = jest.fn();

jest.mock("@common/clients/wallet-client/social/social-wallet-client", () => ({
  SocialWalletClient: { createSocialWalletClient: (...args: unknown[]) => mockCreate(...args) },
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ accountRepository: { setConnectedWallet: jest.fn() } }),
}));
jest.mock("@hooks/wallet/ui/use-connected-social-wallet-modal", () => ({
  useConnectedSocialWalletModal: () => ({ openModal: jest.fn() }),
}));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => (resolve = r));
  return { promise, resolve };
};

const setup = () => {
  const store = createStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <SocialWalletProvider>{children}</SocialWalletProvider>
    </Provider>
  );
  return { store, ...renderHook(() => useContext(SocialWalletContext), { wrapper }) };
};

describe("SocialWalletProvider restore", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockCreate.mockReset();
  });

  it.each([["a social client", { initSocialWallet: jest.fn() }], ["no client", null]])(
    "keeps a mobile client connected while the social restore was pending (%s)",
    async (_, socialWallet) => {
      const created = deferred<unknown>();
      mockCreate.mockReturnValue(created.promise);
      sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
      const { result, store } = setup();
      const mobileClient = { getWalletType: () => "ADENA_MOBILE" } as unknown as WalletClient;

      let restore!: Promise<void>;
      act(() => {
        restore = result.current!.connectSocialWalletClient("google");
      });
      act(() => {
        sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA_MOBILE");
        store.set(WalletState.client, mobileClient);
      });
      await act(async () => {
        created.resolve(socialWallet);
        await restore;
      });

      expect(store.get(WalletState.client)).toBe(mobileClient);
      expect(sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY)).toBe("ADENA_MOBILE");
    },
  );

  it("does not leave the connection loading when it gives up the restore", async () => {
    jest.useFakeTimers();
    try {
      mockCreate.mockResolvedValueOnce(null);
      const { result, store } = setup();
      await act(async () => {
        await result.current!.connect("google");
      });
      expect(result.current!.connectingState).toBe("error");

      const created = deferred<unknown>();
      mockCreate.mockReturnValue(created.promise);
      sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
      let restore!: Promise<void>;
      act(() => {
        restore = result.current!.connectSocialWalletClient("google");
      });
      expect(result.current!.connectingState).toBe("loading");
      act(() => {
        sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "ADENA_MOBILE");
        store.set(WalletState.client, { getWalletType: () => "ADENA_MOBILE" } as unknown as WalletClient);
      });
      await act(async () => {
        created.resolve({ initSocialWallet: jest.fn() });
        await restore;
      });

      expect(result.current!.connectingState).toBe("initial");
    } finally {
      jest.useRealTimers();
    }
  });

  it("installs the restored social client when nothing changed", async () => {
    const socialWallet = { initSocialWallet: jest.fn() };
    mockCreate.mockResolvedValue(socialWallet);
    sessionStorage.setItem(GNOSWAP_WALLET_TYPE_KEY, "SOCIAL_WALLET");
    const { result, store } = setup();

    await act(async () => {
      await result.current!.connectSocialWalletClient("google");
    });

    expect(store.get(WalletState.client)).toBe(socialWallet);
    expect(socialWallet.initSocialWallet).toHaveBeenCalledWith("google", undefined);
  });
});
