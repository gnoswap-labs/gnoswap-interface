import { Provider as JotaiProvider } from "jotai";
import { act, render, screen } from "@testing-library/react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";

import WalletBalanceDetailInfo from "./WalletBalanceDetailInfo";

const renderBalance = (value: string) =>
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <WalletBalanceDetailInfo
          title="Available Balance"
          value={value}
          loading={false}
          breakpoint={DEVICE_TYPE.WEB}
          connected
          isSwitchNetwork={false}
        />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );

describe("WalletBalanceDetailInfo", () => {
  it("shows unavailable data as a dash instead of zero", () => {
    renderBalance("-");
    expect(screen.getByText("-")).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });

  it("still shows a known zero balance as zero", () => {
    renderBalance("0");
    expect(screen.getByText("$0")).toBeInTheDocument();
  });

  it("uses the compact amount only until the full amount fits again", () => {
    const original = globalThis.ResizeObserver;
    let onResize: () => void = jest.fn();
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { onResize = () => callback([], this); }
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    };
    const rect = (width: number) => ({ width }) as DOMRect;
    try {
      const { container, unmount } = renderBalance("2259266.78");
      const slot = container.querySelector(".amount-slot")!;
      const measurement = container.querySelector(".value-measure")!;
      const capacity = jest.spyOn(slot, "getBoundingClientRect").mockReturnValue(rect(100));
      jest.spyOn(measurement, "getBoundingClientRect").mockReturnValue(rect(150));
      act(onResize);
      expect(screen.getByText("$2.25M")).toHaveAttribute("tabindex", "0");

      capacity.mockReturnValue(rect(150));
      act(onResize);
      expect(screen.getByText("$2,259,266.78")).toBeInTheDocument();
      expect(screen.queryByText("$2.25M")).not.toBeInTheDocument();
      unmount();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});
