import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import OpenAdenaMobileButton from "./OpenAdenaMobileButton";

let mockState: unknown = null;
const mockOpenWallet = jest.fn();

jest.mock("@hooks/wallet/data/use-adena-mobile-state", () => ({ useAdenaMobileState: () => mockState }));
jest.mock("@common/clients/wallet-client/adena-mobile", () => ({
  getAdenaMobile: () => ({ openWallet: mockOpenWallet }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const request = (method: string, sent: boolean) => ({ id: "1", method, expiresAt: 0, sent });

const renderButton = () =>
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <OpenAdenaMobileButton method="sign-arbitrary" />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("OpenAdenaMobileButton", () => {
  beforeEach(() => mockOpenWallet.mockClear());

  it("opens Adena for a sent request of its method", () => {
    mockState = { walletLink: "adena://", requests: [request("sign-arbitrary", true)] };
    renderButton();

    fireEvent.click(screen.getByText("Modal:connectAdenaMobile.open"));
    expect(mockOpenWallet).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no link", { walletLink: null, requests: [request("sign-arbitrary", true)] }],
    ["another method", { walletLink: "adena://", requests: [request("sign-and-broadcast", true)] }],
    ["an unsent request", { walletLink: "adena://", requests: [request("sign-arbitrary", false)] }],
    ["no state", null],
  ])("renders nothing with %s", (_, state) => {
    mockState = state;
    renderButton();

    expect(screen.queryByText("Modal:connectAdenaMobile.open")).toBeNull();
  });
});
