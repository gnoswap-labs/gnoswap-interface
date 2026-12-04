import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import AssetInfo, { AssetInfoProps } from "./AssetInfo";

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

  describe("action availability", () => {
    const renderAsset = (breakpoint: DEVICE_TYPE, isReadOnly: boolean) => {
      const handlers = { deposit: jest.fn(), withdraw: jest.fn(), moveTokenPage: jest.fn() };
      render(
        <JotaiProvider>
          <GnoswapThemeProvider>
            <AssetInfo
              asset={{
                path: "gno.land/r/gnoswap/gov/xgns.xGNS",
                type: "GRC20",
                chainId: "Gnoland",
                name: "Staked",
                symbol: "xGNS",
                displaySymbol: "xGNS",
                decimals: 6,
                logoURI: "",
                balance: "10",
                priceID: "gno.land/r/gnoswap/gov/xgns.xGNS",
                createdAt: "",
                isReadOnly,
              }}
              breakpoint={breakpoint}
              {...handlers}
            />
          </GnoswapThemeProvider>
        </JotaiProvider>,
      );
      return handlers;
    };

    it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.TABLET, DEVICE_TYPE.MOBILE])(
      "offers receive, send and token-page navigation for an ordinary asset (%s)",
      async breakpoint => {
        const handlers = renderAsset(breakpoint, false);

        const buttons = screen.getAllByRole("button");
        expect(buttons).toHaveLength(2);
        buttons.forEach(button => fireEvent.click(button));
        fireEvent.click(await screen.findByText("Staked"));

        expect(handlers.deposit).toHaveBeenCalledTimes(1);
        expect(handlers.withdraw).toHaveBeenCalledTimes(1);
        expect(handlers.moveTokenPage).toHaveBeenCalledTimes(1);
      },
    );

    it.each([DEVICE_TYPE.WEB, DEVICE_TYPE.TABLET, DEVICE_TYPE.MOBILE])(
      "renders a read-only asset without receive, send or token-page navigation (%s)",
      async breakpoint => {
        const handlers = renderAsset(breakpoint, true);

        expect(screen.queryAllByRole("button")).toHaveLength(0);
        fireEvent.click(await screen.findByText("Staked"));
        fireEvent.mouseEnter(screen.getByText("Staked"));

        expect(handlers.deposit).not.toHaveBeenCalled();
        expect(handlers.withdraw).not.toHaveBeenCalled();
        expect(handlers.moveTokenPage).not.toHaveBeenCalled();
      },
    );
  });
});
