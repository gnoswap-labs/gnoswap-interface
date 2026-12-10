import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import AssetInfo, { AssetInfoProps } from "./AssetInfo";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("next/router", () => ({
  useRouter: () => ({
    prefetch: jest.fn(() => Promise.resolve()),
    push: jest.fn(() => Promise.resolve(true)),
    replace: jest.fn(() => Promise.resolve(true)),
    pathname: "/test",
    query: {},
    asPath: "/test",
    isReady: true,
  }),
}));

describe("AssetInfo Component", () => {
  it("AssetInfo render", async () => {
    const mockProps: AssetInfoProps = {
      asset: {
        path: "gno.land/r/onbloc/gns",
        type: "GRC20",
        chainId: "Gnoland",
        name: "FOOTBALL WORLD CUB",
        symbol: "GNS",
        displaySymbol: "GNS",
        decimals: 6,
        logoURI:
          "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png",
        balance: "0.000000",
        priceID: "gno.land/r/onbloc/gns",
        createdAt: "",
      },
      deposit: () => null,
      withdraw: () => null,
      moveTokenPage: () => null,
      breakpoint: DEVICE_TYPE.WEB,
    };

    render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <AssetInfo {...mockProps} />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );

    expect(await screen.findByText("FOOTBALL...")).toBeInTheDocument();
    expect(screen.queryByText("FOOTBALL WORLD CUB")).not.toBeInTheDocument();
  });
});

describe("AssetInfo receive/send actions", () => {
  const renderAsset = (
    transfersDisabled: boolean | undefined,
    breakpoint: DEVICE_TYPE,
    path = "gno.land/r/test/token",
    tradable?: boolean,
  ) => {
    const deposit = jest.fn();
    const withdraw = jest.fn();
    const moveTokenPage = jest.fn();
    render(
      <JotaiProvider>
        <GnoswapThemeProvider>
          <AssetInfo
            asset={{
              path,
              type: "GRC20",
              chainId: "Gnoland",
              name: "Token",
              symbol: "TKN",
              displaySymbol: "TKN",
              decimals: 6,
              logoURI: "",
              balance: "1.000000",
              priceID: "gno.land/r/test/token",
              createdAt: "",
              transfersDisabled,
              tradable,
            }}
            deposit={deposit}
            withdraw={withdraw}
            moveTokenPage={moveTokenPage}
            breakpoint={breakpoint}
          />
        </GnoswapThemeProvider>
      </JotaiProvider>,
    );
    return { deposit, withdraw, moveTokenPage };
  };

  it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.TABLET, DEVICE_TYPE.TABLET_M, DEVICE_TYPE.MOBILE])(
    "disables receive and send when transfers are disabled on %s",
    breakpoint => {
      const { deposit, withdraw } = renderAsset(true, breakpoint);
      const receive = screen.getByRole("button", { name: "Wallet:assets.action.receive" });
      const send = screen.getByRole("button", { name: "Wallet:assets.action.send" });

      expect(receive).toBeDisabled();
      expect(send).toBeDisabled();
      fireEvent.click(receive);
      fireEvent.click(send);
      expect(deposit).not.toHaveBeenCalled();
      expect(withdraw).not.toHaveBeenCalled();
    },
  );

  it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.TABLET, DEVICE_TYPE.TABLET_M, DEVICE_TYPE.MOBILE])(
    "keeps receive and send enabled by default on %s",
    breakpoint => {
      const { deposit, withdraw } = renderAsset(undefined, breakpoint);
      const receive = screen.getByRole("button", { name: "Wallet:assets.action.receive" });
      const send = screen.getByRole("button", { name: "Wallet:assets.action.send" });

      expect(receive).toBeEnabled();
      expect(send).toBeEnabled();
      fireEvent.click(receive);
      fireEvent.click(send);
      expect(deposit).toHaveBeenCalledTimes(1);
      expect(withdraw).toHaveBeenCalledTimes(1);
    },
  );

  it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.TABLET, DEVICE_TYPE.TABLET_M, DEVICE_TYPE.MOBILE])(
    "disables receive and send for a non-tradable token on %s",
    breakpoint => {
      const { deposit, withdraw } = renderAsset(undefined, breakpoint, undefined, false);
      const receive = screen.getByRole("button", { name: "Wallet:assets.action.receive" });
      const send = screen.getByRole("button", { name: "Wallet:assets.action.send" });

      expect(send).toBeDisabled();
      expect(receive).toBeDisabled();
      fireEvent.click(send);
      fireEvent.click(receive);
      expect(withdraw).not.toHaveBeenCalled();
      expect(deposit).not.toHaveBeenCalled();
    },
  );

  it("keeps token navigation available when transfers are disabled", () => {
    const { moveTokenPage } = renderAsset(true, DEVICE_TYPE.WEB);

    fireEvent.click(screen.getByText("Token"));
    expect(moveTokenPage).toHaveBeenCalledWith("gno.land/r/test/token");
  });

  it("opens the xGNS detail page for the xGNS receipt", () => {
    const { moveTokenPage } = renderAsset(true, DEVICE_TYPE.WEB, "gno.land/r/gnoswap/gov/xgns.xGNS");
    fireEvent.click(screen.getByText("Token"));
    expect(moveTokenPage).toHaveBeenCalledWith("gno.land/r/gnoswap/gov/xgns.xGNS");
  });
});
