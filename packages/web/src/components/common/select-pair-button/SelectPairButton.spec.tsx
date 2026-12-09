import { fireEvent, render } from "@testing-library/react";
import { createStore, Provider as JotaiProvider, useAtomValue } from "jotai";
import React from "react";

import { useTokenData } from "@hooks/token/data/use-token-data";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { useGetTradableTokens } from "@query/token";
import { CommonState } from "@states/index";

import SelectPairButton from "./SelectPairButton";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: jest.fn() }));
jest.mock("@query/token", () => ({ useGetTradableTokens: jest.fn() }));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: "web", handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/common/use-clear-modal", () => ({ useClearModal: () => jest.fn() }));
jest.mock("@hooks/common/use-esc-close-modal", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@hooks/token/ui/use-token-warning-modal", () => ({
  useTokenWarningModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ isSwitchNetwork: false }) }));
jest.mock("@hooks/common/use-gnoscan-url", () => ({
  useGnoscanUrl: () => ({ getGnoscanUrl: jest.fn(), getRealmUrl: jest.fn(), getTokenUrl: jest.fn() }),
}));

const makeToken = (symbol: string, tradable: boolean): TokenModel => ({
  type: "GRC20",
  chainId: "dev",
  createdAt: "",
  name: symbol,
  path: `gno.land/r/demo/${symbol.toLowerCase()}`,
  decimals: 6,
  symbol,
  displaySymbol: symbol,
  logoURI: "logo.svg",
  priceID: `gno.land/r/demo/${symbol.toLowerCase()}`,
  isVerified: true,
  tradable,
});

const tradableToken = makeToken("TRD", true);
const nonTradableToken = makeToken("NTD", false);

/** Stands in for the app's modal layer, which shows whatever the button put into the modal content. */
const ModalHost: React.FC = () => <>{useAtomValue(CommonState.modalContent)}</>;

const openSelector = (button: React.ReactElement) => {
  const result = render(
    <JotaiProvider store={createStore()}>
      <GnoswapThemeProvider>
        {button}
        <ModalHost />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );
  fireEvent.click(result.container.querySelector(".not-selected-token")!);

  return Array.from(document.querySelectorAll(".token-list-wrapper .list .token-symbol")).map(el => el.textContent);
};

describe("SelectPairButton token selector", () => {
  beforeEach(() => {
    localStorage.clear();
    (useTokenData as jest.Mock).mockReturnValue({
      tokens: [tradableToken, nonTradableToken],
      getTokenUSDPrice: () => null,
      displayBalanceStringMap: {},
    });
    (useGetTradableTokens as jest.Mock).mockReturnValue({ data: { tokens: [tradableToken] }, isFetched: true });
  });

  it("opens a selector that leaves out tokens that cannot be traded when it is for trading", () => {
    expect(openSelector(<SelectPairButton token={null} changeToken={jest.fn()} tradableOnly />)).toEqual(["TRD"]);
  });

  it("opens a selector with every token otherwise", () => {
    expect(openSelector(<SelectPairButton token={null} changeToken={jest.fn()} />)).toEqual(["NTD", "TRD"]);
  });
});
