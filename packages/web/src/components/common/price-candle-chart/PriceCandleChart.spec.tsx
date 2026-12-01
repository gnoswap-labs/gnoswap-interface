import { act, fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren, ReactElement } from "react";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { formatTokenExchangeRate } from "@utils/stake-position-utils";

import { formatTokenCandlePrice } from "@layouts/token-detail/components/token-chart/TokenCandles";

import PriceCandleChart, { type PriceBar } from "./PriceCandleChart";

const mockCandles = {
  applyOptions: jest.fn(),
  setData: jest.fn(),
  update: jest.fn(),
  barsInLogicalRange: jest.fn().mockReturnValue({ barsBefore: 10 }),
  priceScale: () => mockPriceScale,
};
const mockVolume = { setData: jest.fn(), update: jest.fn(), priceScale: () => mockPriceScale };
const mockTimeScale = {
  getVisibleLogicalRange: jest.fn().mockReturnValue({ from: -4.25, to: 9.75 }),
  setVisibleLogicalRange: jest.fn(),
  fitContent: jest.fn(),
  width: jest.fn().mockReturnValue(300),
  options: jest.fn().mockReturnValue({ minBarSpacing: 0.5 }),
  applyOptions: jest.fn(),
  scrollPosition: jest.fn().mockReturnValue(5),
  scrollToPosition: jest.fn(),
  height: jest.fn().mockReturnValue(28),
  subscribeVisibleLogicalRangeChange: jest.fn(),
  unsubscribeVisibleLogicalRangeChange: jest.fn(),
};
const mockSubscribeCrosshairMove = jest.fn();
const mockRemove = jest.fn();
const mockResize = jest.fn();
const mockUnsubscribeCrosshairMove = jest.fn();
const mockPriceScale = {
  options: jest.fn().mockReturnValue({ autoScale: true }),
  applyOptions: jest.fn(),
  width: jest.fn().mockReturnValue(70),
};
const mockPanes = [
  { setStretchFactor: jest.fn(), getHTMLElement: jest.fn().mockReturnValue(null) },
  { setStretchFactor: jest.fn(), getHTMLElement: jest.fn().mockReturnValue(null) },
];
const mockCreateChart = jest.fn().mockImplementation(() => ({
  addSeries: jest.fn().mockReturnValueOnce(mockCandles).mockReturnValueOnce(mockVolume),
  priceScale: () => mockPriceScale,
  timeScale: () => mockTimeScale,
  panes: () => mockPanes,
  subscribeCrosshairMove: mockSubscribeCrosshairMove,
  unsubscribeCrosshairMove: mockUnsubscribeCrosshairMove,
  resize: mockResize,
  remove: mockRemove,
}));

const mockTheme = {
  color: {
    chartCandleUp: "green",
    chartCandleDown: "red",
    chartWickUp: "teal",
    chartWickDown: "rose",
    chartVolumeUp: "mint",
    chartVolumeDown: "coral",
    background28: "black",
    background05: "gray",
    text04: "white",
    border03: "gray",
    border14: "gray",
  },
};
jest.mock("@emotion/react", () => ({
  ...jest.requireActual("@emotion/react"),
  useTheme: () => mockTheme,
}));
let mockLanguage = "en";
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: mockLanguage, resolvedLanguage: mockLanguage } }),
}));
jest.mock("./PriceCandleChart.styles", () => ({ CandleTooltip: "div", ChartNavigation: "div" }));
jest.mock("@components/common/loading-spinner/LoadingSpinner", () => ({
  __esModule: true,
  default: () => <span />,
}));
jest.mock(
  "lightweight-charts",
  () => ({
    CandlestickSeries: "candles",
    HistogramSeries: "volume",
    TickMarkType: { Year: 0, Month: 1, DayOfMonth: 2, Time: 3, TimeWithSeconds: 4 },
    ColorType: { Solid: "solid" },
    CrosshairMode: { Normal: 0 },
    LineStyle: { Dotted: 1 },
    createChart: (...args: unknown[]) => mockCreateChart(...args),
  }),
  { virtual: true },
);

const firstPage: PriceBar[] = [
  { time: 291600, open: 1, high: 2, low: 1, close: 2, volume: 3 },
  { time: 291900, open: 2, high: 3, low: 2, close: 3, volume: 4 },
];
const olderPage: PriceBar[] = [{ time: 282000, open: 1, high: 1, low: 1, close: 1, volume: 2 }];
const props = {
  identity: "pool",
  interval: 300,
  daily: false,
  label: "Price chart",
  volumeSymbols: ["GNOT", "GNS"] as const,
  formatCandlePrice: (value: number) => formatTokenExchangeRate(value, { maxSignificantDigits: 6, minLimit: 0.000001 }),
  loadingLabel: "Loading price history",
  emptyLabel: "No price history",
  searchOlderLabel: "Search older history",
  errorLabel: "Could not load price history",
  retryLabel: "Retry",
};

function ChartProviders({ children }: PropsWithChildren) {
  return (
    <JotaiProvider>
      <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
    </JotaiProvider>
  );
}

const render = (ui: ReactElement) => rtlRender(ui, { wrapper: ChartProviders });

let mockResizeObserverCallback: ResizeObserverCallback | null = null;

beforeAll(() => {
  global.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      mockResizeObserverCallback = callback;
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockLanguage = "en";
  mockCandles.barsInLogicalRange.mockReset().mockReturnValue({ barsBefore: Infinity });
  mockResizeObserverCallback = null;
  mockResize.mockReset();
  mockTimeScale.getVisibleLogicalRange.mockReturnValue({ from: -4.25, to: 9.75 });
  mockTimeScale.scrollPosition.mockReset().mockReturnValue(5);
  mockTimeScale.setVisibleLogicalRange.mockReset();
  mockTimeScale.fitContent.mockReset();
  mockTimeScale.width.mockReset().mockReturnValue(300);
  mockTimeScale.options.mockReset().mockReturnValue({ minBarSpacing: 0.5 });
  mockTimeScale.applyOptions.mockReset();
  mockTimeScale.scrollToPosition.mockReset();
  mockPriceScale.options.mockReset().mockReturnValue({ autoScale: true });
  mockPriceScale.applyOptions.mockReset();
  jest.spyOn(Date, "now").mockReturnValue(300000000);
});
afterEach(() => {
  jest.restoreAllMocks();
});

it.each([[firstPage], [[]]])("keeps initial loading visible until the candle request settles", async result => {
  let resolvePage!: (bars: PriceBar[]) => void;
  const loadPage = jest.fn(
    () =>
      new Promise<PriceBar[]>(resolve => {
        resolvePage = resolve;
      }),
  );
  render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("status")).toHaveAttribute("aria-label", props.loadingLabel);
  expect(screen.queryByText(props.loadingLabel)).not.toBeInTheDocument();
  expect(screen.queryByText(props.emptyLabel)).not.toBeInTheDocument();
  await act(async () => resolvePage(result));
  if (result.length) {
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  } else {
    expect(screen.getByRole("status")).toHaveTextContent(props.emptyLabel);
  }
});

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

it("reveals the hovered candle's OHLC and both token volumes without a permanent volume caption", async () => {
  const bar = { ...firstPage[0], quoteVolume: 7 };
  render(<PriceCandleChart {...props} loadPage={jest.fn().mockResolvedValue([bar])} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const onMove = mockSubscribeCrosshairMove.mock.calls[0][0];
  act(() => {
    onMove({
      point: { x: 40, y: 100 },
      time: bar.time,
      seriesData: new Map([
        [mockCandles, { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close }],
      ]),
    });
  });
  const tooltip = screen.getByRole("tooltip");
  expect(Array.from(tooltip.querySelectorAll("strong"), node => node.textContent)).toEqual([
    "2",
    "1",
    "1",
    "2",
    "3 GNOT",
    "7 GNS",
  ]);
  expect(screen.getAllByText("common:candleTooltip.volume")).toHaveLength(1);
  expect(screen.queryByText("Volume (GNOT)")).not.toBeInTheDocument();

  act(() => onMove({ point: undefined, time: undefined, seriesData: new Map() }));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("portals candle details beyond clipping ancestors and keeps the measured tooltip inside the viewport", async () => {
  jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.getAttribute("role") === "tooltip"
      ? { left: 0, top: 0, width: 250, height: 150, right: 250, bottom: 150, x: 0, y: 0, toJSON() {} }
      : { left: 700, top: 500, width: 300, height: 200, right: 1000, bottom: 700, x: 700, y: 500, toJSON() {} };
  });
  const { container } = render(
    <div style={{ overflow: "hidden" }}>
      <PriceCandleChart {...props} loadPage={jest.fn().mockResolvedValue(firstPage)} />
    </div>,
  );
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const onMove = mockSubscribeCrosshairMove.mock.calls[0][0];
  act(() =>
    onMove({
      point: { x: 300, y: 200 },
      time: firstPage[0].time,
      seriesData: new Map<typeof mockCandles | typeof mockVolume, PriceBar | { time: number; value: number }>([
        [mockCandles, firstPage[0]],
        [mockVolume, { time: firstPage[0].time, value: firstPage[0].volume }],
      ]),
    }),
  );
  const tooltip = screen.getByRole("tooltip");
  expect(document.body).toContainElement(tooltip);
  expect(container).not.toContainElement(tooltip);
  expect(Number.parseFloat(tooltip.style.left)).toBeGreaterThanOrEqual(8);
  expect(Number.parseFloat(tooltip.style.left) + 250).toBeLessThanOrEqual(window.innerWidth - 8);
  expect(Number.parseFloat(tooltip.style.top) + 150).toBeLessThanOrEqual(window.innerHeight - 8);
  fireEvent.scroll(window);
  fireEvent.resize(window);
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it.each([false, true])(
  "derives navigation from the current view and restores it without reloading history (all=%s)",
  async all => {
    const defaultOffset = all ? 0 : 2;
    let visible = { from: 0, to: 1 + defaultOffset };
    const changeRange = (range: { from: number; to: number }) => {
      visible = range;
      mockTimeScale.getVisibleLogicalRange.mockReturnValue(range);
      mockTimeScale.scrollPosition.mockReturnValue(range.to - 1);
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0]?.[0](range);
    };
    mockTimeScale.setVisibleLogicalRange.mockImplementation(changeRange);
    mockTimeScale.fitContent.mockImplementation(() => changeRange({ from: 0, to: 1 }));
    mockTimeScale.scrollToPosition.mockImplementation((offset: number) => {
      const to = 1 + offset;
      changeRange({ from: to - (visible.to - visible.from), to });
    });
    mockPriceScale.applyOptions.mockImplementation((options: { autoScale?: boolean }) => {
      if (options.autoScale !== undefined) mockPriceScale.options.mockReturnValue({ autoScale: options.autoScale });
    });
    const loadPage = jest.fn().mockResolvedValue(firstPage);
    const loadAll = jest.fn().mockResolvedValue(firstPage);
    render(<PriceCandleChart {...props} all={all} loadPage={loadPage} loadAll={loadAll} />);
    await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
    if (all) {
      await act(nextFrame);
    }
    const initial = { ...visible };
    const reset = () => screen.queryByRole("button", { name: "Reset chart view" });
    const latest = () => screen.queryByRole("button", { name: "Scroll to the most recent bar" });
    await waitFor(() => expect(reset()).not.toBeInTheDocument());

    act(() => changeRange({ from: initial.from - 20, to: initial.to - 20 }));
    await waitFor(() => expect(latest()).toBeInTheDocument());
    expect(reset()).toBeInTheDocument();
    act(() => changeRange(initial));
    await waitFor(() => expect(reset()).not.toBeInTheDocument());
    expect(latest()).not.toBeInTheDocument();

    const zoomed = { from: initial.to - (initial.to - initial.from) / 2, to: initial.to };
    act(() => changeRange(zoomed));
    await waitFor(() => expect(reset()).toBeInTheDocument());
    expect(latest()).not.toBeInTheDocument();
    act(() => changeRange({ from: zoomed.from - 20, to: zoomed.to - 20 }));
    await waitFor(() => expect(latest()).toBeInTheDocument());
    fireEvent.click(latest()!);
    await waitFor(() => expect(latest()).not.toBeInTheDocument());
    expect(reset()).toBeInTheDocument();
    expect(visible).toEqual(zoomed);

    fireEvent.click(reset()!);
    await waitFor(() => expect(reset()).not.toBeInTheDocument());
    expect(visible).toEqual(initial);

    mockPriceScale.options.mockReturnValue({ autoScale: false });
    fireEvent.pointerUp(document);
    await waitFor(() => expect(reset()).toBeInTheDocument());
    expect(latest()).not.toBeInTheDocument();
    mockPriceScale.options.mockReturnValue({ autoScale: true });
    fireEvent.pointerUp(document);
    await waitFor(() => expect(reset()).not.toBeInTheDocument());

    mockPriceScale.options.mockReturnValue({ autoScale: false });
    fireEvent.pointerUp(document);
    await waitFor(() => expect(reset()).toBeInTheDocument());
    fireEvent.click(reset()!);
    await waitFor(() => expect(reset()).not.toBeInTheDocument());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(loadPage).toHaveBeenCalledTimes(all ? 0 : 1);
    expect(loadAll).toHaveBeenCalledTimes(1);
    expect(mockCandles.setData).toHaveBeenCalledTimes(1);
    expect(mockRemove).not.toHaveBeenCalled();
  },
);

it("preserves distinct token axis ticks when three significant digits would collapse them", async () => {
  const bar = { ...firstPage[0], open: 0.07, high: 0.07005, low: 0.06995, close: 0.07 };
  render(
    <PriceCandleChart
      {...props}
      formatCandlePrice={formatTokenCandlePrice}
      loadPage={jest.fn().mockResolvedValue([bar])}
    />,
  );
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const axisFormat = mockCandles.applyOptions.mock.calls[0][0].priceFormat;
  expect(axisFormat.minMove).toBe(0.000001);
  expect(axisFormat.formatter(0.07)).toBe("0.07");
  expect(axisFormat.tickmarksFormatter([0.06995, 0.07, 0.07005])).toEqual(["0.069950", "0.070000", "0.070050"]);
});

it.each([-0.07, 0])("retains nonpositive candle values and usable price increments (close=%s)", async close => {
  const bar = { ...firstPage[0], open: close, high: close + 0.001, low: close - 0.001, close };
  render(<PriceCandleChart {...props} loadPage={jest.fn().mockResolvedValue([bar])} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  expect(mockCandles.setData).toHaveBeenCalledWith([
    { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close },
  ]);
  const { minMove } = mockCandles.applyOptions.mock.calls[0][0].priceFormat;
  expect(Number.isFinite(minMove)).toBe(true);
  expect(minMove).toBeGreaterThan(0);
});

it.each(["wick", "earlier candle"])(
  "preserves small axis prices with a zero latest close and a nonzero %s",
  async source => {
    const zero = { ...firstPage[0], open: 0, high: 0, low: 0, close: 0 };
    const small = { ...zero, open: 0.000001, high: 0.000002, low: 0, close: 0 };
    const page = source === "wick" ? [small] : [small, { ...zero, time: zero.time + 300 }];
    render(
      <PriceCandleChart
        {...props}
        formatCandlePrice={price => price.toFixed(2)}
        loadPage={jest.fn().mockResolvedValue(page)}
      />,
    );
    await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
    const axisFormat = mockCandles.applyOptions.mock.calls[0][0].priceFormat;
    expect(axisFormat.minMove).toBeLessThanOrEqual(0.000001);
    const labels = axisFormat.tickmarksFormatter([0, 0.000001, 0.000002]);
    expect(labels.map(Number)).toEqual([0, 0.000001, 0.000002]);
  },
);

it("keeps loaded candles and the visible range after an older page fails, then retries on the next pan", async () => {
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce(firstPage)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(olderPage);
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));

  const panLeft = () => {
    act(() => {
      mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      const onRange = mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0];
      onRange({ from: 0, to: 10 });
    });
  };
  panLeft();
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByText("Could not load price history")).toBeInTheDocument());
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  expect(mockCandles.setData).toHaveBeenCalledTimes(1);
  expect(mockCreateChart).toHaveBeenCalledTimes(1);

  panLeft();
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadPage).toHaveBeenNthCalledWith(3, 273300, 282300);

  expect(screen.queryByText("Could not load price history")).not.toBeInTheDocument();
  expect(mockCreateChart).toHaveBeenCalledTimes(1);
});

it("keeps the loaded chart unobstructed while fetching an older page", async () => {
  let finish!: (bars: PriceBar[]) => void;
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce(firstPage)
    .mockImplementationOnce(
      () =>
        new Promise<PriceBar[]>(resolve => {
          finish = resolve;
        }),
    );
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));

  act(() => {
    mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: 0, to: 10 });
  });
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(mockCandles.setData).toHaveBeenCalledTimes(1);
  act(() => finish(olderPage));
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
});

it("offers a full retry when the initial history page fails", async () => {
  const loadPage = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(firstPage);
  render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await screen.findByRole("button", { name: "Retry" });
  expect(mockCandles.setData).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

it("advances one bounded window per action across empty and sparse history without using candle time as the cursor", async () => {
  const sparse = [{ ...firstPage[0], time: 264600 }];
  const earlier = [{ ...olderPage[0], time: 246600 }];
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(sparse)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(earlier);
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await screen.findByRole("button", { name: "Search older history" });
  expect(loadPage).toHaveBeenNthCalledWith(1, 282300, 300300);
  expect(loadPage).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "Search older history" }));
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(2));
  await screen.findByRole("button", { name: "Search older history" });
  fireEvent.click(screen.getByRole("button", { name: "Search older history" }));
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  expect(loadPage).toHaveBeenNthCalledWith(2, 273300, 282300);
  expect(loadPage).toHaveBeenNthCalledWith(3, 264300, 273300);

  const panLeft = () => {
    act(() => {
      mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: 0, to: 10 });
    });
  };
  panLeft();
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(4));
  expect(mockCandles.setData).toHaveBeenCalledTimes(1);
  expect(loadPage).toHaveBeenNthCalledWith(4, 255300, 264300);
  panLeft();
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadPage).toHaveBeenNthCalledWith(5, 246300, 255300);
});

it("keeps All bounded and searchable without a full-history loader", async () => {
  jest.spyOn(Date, "now").mockReturnValue(100 * 86400 * 1000);
  const loadPage = jest.fn().mockResolvedValue([]);
  render(<PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} />);
  await screen.findByRole("button", { name: "Search older history" });
  expect(loadPage.mock.calls).toEqual([
    [71 * 86400, 101 * 86400],
    [41 * 86400, 71 * 86400],
  ]);
  expect(mockTimeScale.fitContent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Search older history" }));
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(3));
  expect(loadPage).toHaveBeenNthCalledWith(3, 11 * 86400, 41 * 86400);
});

it("keeps the existing All viewport and older paging without a full-history loader", async () => {
  jest.spyOn(Date, "now").mockReturnValue(200 * 86400 * 1000);
  const loadPage = jest.fn(async (start: number, end: number) =>
    Array.from({ length: (end - start) / 86400 }, (_, index) => ({
      ...firstPage[0],
      time: start + index * 86400,
    })),
  );
  const { container } = render(<PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  expect(loadPage.mock.calls).toEqual([
    [171 * 86400, 201 * 86400],
    [141 * 86400, 171 * 86400],
  ]);
  expect(mockTimeScale.setVisibleLogicalRange).toHaveBeenCalledWith({ from: 30, to: 59 });
  expect(mockTimeScale.fitContent).not.toHaveBeenCalled();
  expect(mockTimeScale.applyOptions).not.toHaveBeenCalled();
  act(() => {
    mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: 0, to: 30 });
  });
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(3));
  expect(loadPage).toHaveBeenNthCalledWith(3, 111 * 86400, 141 * 86400);
  expect(mockTimeScale.fitContent).not.toHaveBeenCalled();
});

it.each([300, 1000])("fits all 1000 candles initially, after resize, and on reset (plot width %s)", async initialWidth => {
  jest.spyOn(Date, "now").mockReturnValue(1000 * 86400 * 1000);
  const history = Array.from({ length: 1000 }, (_, index) => ({ ...firstPage[0], time: index * 86400 }));
  const loadAll = jest.fn().mockResolvedValue(history);
  const loadPage = jest.fn();
  let plotWidth = initialWidth;
  let minimum = 0.5;
  let visible = { from: 400, to: 999 };
  mockTimeScale.width.mockImplementation(() => plotWidth);
  mockTimeScale.options.mockImplementation(() => ({ minBarSpacing: minimum }));
  mockTimeScale.applyOptions.mockImplementation(options => {
    minimum = options.minBarSpacing;
  });
  mockTimeScale.getVisibleLogicalRange.mockImplementation(() => visible);
  mockTimeScale.scrollPosition.mockImplementation(() => visible.to - 999);
  mockTimeScale.fitContent.mockImplementation(() => {
    const spacing = Math.max(minimum, plotWidth / history.length);
    visible = { from: history.length - plotWidth / spacing, to: 999 };
  });
  mockResize.mockImplementation((width: number) => {
    const nextWidth = width - mockPriceScale.width();
    const spacing = Math.max(minimum, nextWidth / (visible.to - visible.from + 1));
    visible = { from: visible.to - nextWidth / spacing + 1, to: visible.to };
    plotWidth = nextWidth;
  });

  render(<PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  await act(nextFrame);
  expect(visible.from).toBeCloseTo(0);
  expect(visible.to).toBe(999);

  const resize = mockResizeObserverCallback as ResizeObserverCallback | null;
  if (!resize) throw new Error("Missing chart resize observer");
  act(() => {
    resize([{ contentRect: { width: 170, height: 400 } } as ResizeObserverEntry], {} as ResizeObserver);
  });
  expect(visible.from).toBeCloseTo(0);
  expect(visible.to).toBe(999);

  act(() => {
    visible = { from: 500, to: 999 };
    mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Reset chart view" }));
  await waitFor(() => {
    expect(visible.from).toBeCloseTo(0);
    expect(visible.to).toBe(999);
  });
  expect(loadAll).toHaveBeenCalledTimes(1);
  expect(loadPage).not.toHaveBeenCalled();
});

it("fetches All once, fits the complete history, and polls only bounded recent candles", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(200 * 86400 * 1000);
  const old = { ...firstPage[0], time: 10 * 86400 };
  const recent = { ...firstPage[1], time: 200 * 86400 };
  const updated = { ...recent, close: 4, high: 4 };
  const next = { ...updated, time: 201 * 86400 };
  const loadAll = jest.fn().mockResolvedValue([old, recent]);
  const loadPage = jest.fn().mockResolvedValue([updated, next]);
  const { container, unmount } = render(
    <PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />,
  );
  try {
    await act(async () => {});
    expect(loadAll).toHaveBeenCalledTimes(1);
    expect(loadPage).not.toHaveBeenCalled();
    expect(mockCandles.setData.mock.calls[0][0].map((bar: PriceBar) => bar.time)).toEqual([old.time, recent.time]);
    expect(mockTimeScale.fitContent).toHaveBeenCalledTimes(1);
    act(() => {
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -1 });
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -10, to: 0 });
    });
    expect(loadPage).not.toHaveBeenCalled();
    jest.setSystemTime(201 * 86400 * 1000);
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(loadAll).toHaveBeenCalledTimes(1);
    expect(loadPage).toHaveBeenCalledWith(200 * 86400, 202 * 86400);
    expect(mockCandles.setData).toHaveBeenCalledTimes(1);
    expect(mockCandles.update).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it.each([
  { label: "following", panned: false, pendingFit: false, refreshBeforeFit: false },
  { label: "panned", panned: true, pendingFit: false, refreshBeforeFit: false },
  { label: "panned before the fit frame", panned: true, pendingFit: true, refreshBeforeFit: false },
  { label: "refreshed before the fit frame", panned: false, pendingFit: true, refreshBeforeFit: true },
])(
  "preserves the $label All viewport when the next UTC daily candle arrives",
  async ({ panned, pendingFit, refreshBeforeFit }) => {
    jest.useFakeTimers();
    jest.setSystemTime(1000 * 86400 * 1000 - 2000);
    const history = Array.from({ length: 1000 }, (_, index) => ({ ...firstPage[0], time: index * 86400 }));
    const last = history[history.length - 1];
    const updated = { ...last, high: 3, close: 3 };
    const next = { ...last, time: 1000 * 86400 };
    const loadAll = jest.fn().mockResolvedValue(history);
    const loadPage = jest.fn().mockResolvedValue([updated, next]);
    let visible = { from: 0, to: 999 };
    let lastIndex = 999;
    mockTimeScale.getVisibleLogicalRange.mockImplementation(() => visible);
    mockTimeScale.scrollPosition.mockImplementation(() => visible.to - lastIndex);
    mockTimeScale.setVisibleLogicalRange.mockImplementation(range => {
      visible = range;
      lastIndex = 1000;
    });
    const { container, unmount } = render(
      <PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />,
    );
    try {
      await act(async () => {});
      expect(mockCandles.setData).toHaveBeenCalledTimes(1);
      expect(mockTimeScale.fitContent).toHaveBeenCalledTimes(1);
      if (!pendingFit) {
        await act(async () => {
          jest.advanceTimersByTime(32);
        });
      }
      if (panned) {
        act(() => {
          visible = { from: -120.25, to: 879.75 };
          fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
          mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
        });
      }
      if (refreshBeforeFit) {
        jest.setSystemTime(1000 * 86400 * 1000 + 1000);
        await act(async () => {
          fireEvent(document, new Event("visibilitychange"));
        });
      } else {
        await act(async () => {
          jest.advanceTimersByTime(5000);
        });
      }
      expect(loadAll).toHaveBeenCalledTimes(1);
      expect(loadPage).toHaveBeenCalledWith(999 * 86400, 1001 * 86400);
      expect(mockCandles.update).toHaveBeenCalledTimes(2);
      expect(mockTimeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith(
        panned ? { from: -120.25, to: 879.75 } : { from: 1, to: 1000 },
      );
    } finally {
      unmount();
      jest.useRealTimers();
    }
  },
);

it("does not offer older paging after an empty All response", async () => {
  const loadPage = jest.fn();
  const loadAll = jest.fn().mockResolvedValue([]);
  render(<PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />);
  expect(await screen.findByText(props.emptyLabel)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: props.searchOlderLabel })).not.toBeInTheDocument();
  expect(loadAll).toHaveBeenCalledTimes(1);
  expect(loadPage).not.toHaveBeenCalled();
});

it("retries a failed All request without replacing the error with partial polling data", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(200 * 86400 * 1000);
  const bar = { ...firstPage[0], time: 100 * 86400 };
  const loadAll = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([bar]);
  const loadPage = jest.fn().mockResolvedValue([]);
  const { unmount } = render(
    <PriceCandleChart {...props} interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />,
  );
  try {
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(loadPage).not.toHaveBeenCalled();
    expect(loadAll).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(loadAll).toHaveBeenCalledTimes(2);
    expect(mockTimeScale.fitContent).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it.each(["resolve", "reject"])("ignores a stale All load after switching resolution (%s)", async outcome => {
  const pending = Promise.withResolvers<PriceBar[]>();
  const loadAll = jest.fn().mockReturnValue(pending.promise);
  const recent = { ...firstPage[1], time: 300000 };
  const loadPage = jest.fn().mockResolvedValue([recent]);
  const { rerender } = render(
    <PriceCandleChart {...props} identity="all" interval={86400} daily all loadPage={loadPage} loadAll={loadAll} />,
  );
  expect(loadAll).toHaveBeenCalledTimes(1);
  rerender(<PriceCandleChart {...props} identity="5m" loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  await act(async () => {
    if (outcome === "resolve") pending.resolve([{ ...recent, time: 86400 }]);
    else pending.reject(new Error("stale request failed"));
  });
  expect(mockCandles.setData).toHaveBeenCalledTimes(1);
  expect(mockTimeScale.fitContent).not.toHaveBeenCalled();
  expect(screen.queryByText(props.errorLabel)).not.toBeInTheDocument();
});

it("reuses the history boundary after switching resolution", async () => {
  const loadAll = jest.fn().mockResolvedValue([firstPage[0]]);
  const loadPage = jest.fn().mockResolvedValue(firstPage);
  const { rerender } = render(<PriceCandleChart {...props} identity="1h" interval={3600} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  rerender(<PriceCandleChart {...props} identity="5m" interval={300} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadAll).toHaveBeenCalledTimes(1);
});

it("rebuilds the chart and formats both volumes when the app language changes", async () => {
  const bar = { ...firstPage[0], volume: 1234.5, quoteVolume: 1234.5 };
  const loadPage = jest.fn().mockResolvedValue([bar]);
  const { rerender } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));

  mockLanguage = "fr";
  rerender(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(mockCreateChart.mock.calls[1][1].localization.locale).toBe("fr");

  act(() => {
    mockSubscribeCrosshairMove.mock.calls[1][0]({
      point: { x: 40, y: 100 },
      time: bar.time,
      seriesData: new Map([[mockCandles, bar]]),
    });
  });
  const localizedVolume = new Intl.NumberFormat("fr", { maximumSignificantDigits: 12 }).format(bar.volume);
  expect(Array.from(screen.getByRole("tooltip").querySelectorAll("strong"), node => node.textContent).slice(4)).toEqual(
    [`${localizedVolume} GNOT`, `${localizedVolume} GNS`],
  );
});

it("clamps an empty tail to the earliest day and removes the older-history action", async () => {
  const earliest = 3 * 86400;
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: earliest }]);
  const loadPage = jest.fn().mockResolvedValue([]);
  render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  for (let click = 0; click < 3; click++) {
    fireEvent.click(await screen.findByRole("button", { name: props.searchOlderLabel }));
  }
  await screen.findByText(props.emptyLabel);
  expect(loadPage.mock.calls.at(-1)?.[0]).toBe(earliest);
  expect(screen.queryByRole("button", { name: props.searchOlderLabel })).not.toBeInTheDocument();
});

it("stops filling a permanently empty tail at the earliest day after a pan", async () => {
  const earliest = 3 * 86400;
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: earliest }]);
  const loadPage = jest.fn().mockResolvedValueOnce(firstPage).mockResolvedValue([]);
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -30 });
  const pan = () => {
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -30, to: 0 }));
  };
  pan();
  await waitFor(() => expect(loadPage.mock.calls.at(-1)?.[0]).toBe(earliest));
  pan();
  await act(nextFrame);
  expect(loadPage).toHaveBeenCalledTimes(4);
});

it("never requests 5-minute history before the earliest day when a wide zoom needs more than 120 candles", async () => {
  const interval = 300;
  jest.spyOn(Date, "now").mockReturnValue(10_000 * 86400 * 1000);
  const firstStart = 10_000 * 86400 + interval - 60 * interval;
  const earliest = firstStart - 50 * interval;
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: earliest }]);
  const loadPage = jest.fn(async (start: number, end: number) =>
    start < firstStart
      ? []
      : Array.from({ length: (end - start) / interval }, (_, index) => ({ ...firstPage[0], time: start + index * interval })),
  );
  const { container } = render(<PriceCandleChart {...props} interval={interval} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -600 });
  const pan = async () => {
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -600, to: 60 }));
    for (let frame = 0; frame < 5; frame++) await act(nextFrame);
  };
  try {
    await pan();
    await pan();
    expect(loadPage.mock.calls.slice(1)).toEqual([[earliest, firstStart]]);
  } finally {
    mockCandles.barsInLogicalRange.mockReset().mockReturnValue({ barsBefore: 10 });
  }
});

it.each(["rejects", "is empty"])("retries a boundary lookup that %s when the chart reinitializes", async outcome => {
  const interval = 300;
  jest.spyOn(Date, "now").mockReturnValue(10_000 * 86400 * 1000);
  const firstStart = 10_000 * 86400 + interval - 60 * interval;
  const earliest = firstStart - 50 * interval;
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: earliest }]);
  if (outcome === "rejects") loadAll.mockRejectedValueOnce(new Error("offline"));
  else loadAll.mockResolvedValueOnce([]);
  const loadPage = jest.fn(async (start: number, end: number) =>
    start < firstStart
      ? []
      : Array.from({ length: (end - start) / interval }, (_, index) => ({ ...firstPage[0], time: start + index * interval })),
  );
  const { container, rerender } = render(
    <PriceCandleChart {...props} identity="first" interval={interval} loadPage={loadPage} loadAll={loadAll} />,
  );
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  await act(nextFrame);
  rerender(<PriceCandleChart {...props} identity="second" interval={interval} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadAll).toHaveBeenCalledTimes(2);
  mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -600 });
  try {
    const pages = loadPage.mock.calls.length;
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls.at(-1)![0]({ from: -600, to: 60 }));
    for (let frame = 0; frame < 5; frame++) await act(nextFrame);
    expect(loadPage.mock.calls.slice(pages)).toEqual([[earliest, firstStart]]);
  } finally {
    mockCandles.barsInLogicalRange.mockReset().mockReturnValue({ barsBefore: 10 });
  }
});

it("refreshes the latest candle and appends new buckets without discarding history or the viewport", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(300000000);
  const recent = { ...firstPage[1], time: 300000 };
  const updated = { ...recent, high: 5, close: 4, volume: 8 };
  const next = { ...recent, time: 300300, open: 4, high: 6, close: 6, volume: 2 };
  const loadPage = jest.fn().mockResolvedValueOnce([firstPage[0], recent]).mockResolvedValueOnce([updated, next]);
  const { unmount } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  try {
    await act(async () => {});
    expect(mockCandles.setData).toHaveBeenCalledTimes(1);
    jest.setSystemTime(300300000);
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(loadPage).toHaveBeenNthCalledWith(2, 300000, 300600);
    expect(mockCandles.update.mock.calls.map(([bar]) => bar)).toEqual([
      { time: 300000, open: 2, high: 5, low: 2, close: 4 },
      { time: 300300, open: 4, high: 6, low: 2, close: 6 },
    ]);
    expect(mockCandles.setData).toHaveBeenCalledTimes(1);
    expect(mockVolume.update.mock.calls.map(([bar]) => bar.value)).toEqual([8, 2]);

    unmount();
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(loadPage).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it("pauses polling in hidden tabs and retains prices after a refresh failure until recovery", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(300000000);
  let hidden = false;
  jest.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  const bar = { ...firstPage[1], time: 300000 };
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce([bar])
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce([{ ...bar, close: 4, high: 4 }]);
  const { unmount } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  try {
    await act(async () => {});
    hidden = true;
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(loadPage).toHaveBeenCalledTimes(1);
    hidden = false;
    await act(async () => {
      fireEvent(document, new Event("visibilitychange"));
    });
    expect(loadPage).toHaveBeenCalledTimes(2);
    expect(mockCandles.setData).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Could not load price history")).not.toBeInTheDocument();
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(mockCandles.update).toHaveBeenLastCalledWith({ time: 300000, open: 2, high: 4, low: 2, close: 4 });
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it("formats negative token price-axis ticks with one minus sign", async () => {
  render(
    <PriceCandleChart
      {...props}
      formatCandlePrice={formatTokenCandlePrice}
      loadPage={jest.fn().mockResolvedValue(firstPage)}
    />,
  );
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const format = mockCandles.applyOptions.mock.calls[0][0].priceFormat.tickmarksFormatter;
  expect(format([-200, -0.5, 0, 0.5, 200])).toEqual(["-200", "-0.5", "0", "0.5", "200"]);
});

it.each([300, 3600, 14400])("keeps intraday ticks and crosshair times in UTC (interval=%s)", async interval => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse("2027-01-01T00:05:00Z"));
  const time = Date.parse("2027-01-01T00:00:00Z") / 1000;
  const bar = { ...firstPage[0], time };
  render(<PriceCandleChart {...props} interval={interval} loadPage={jest.fn().mockResolvedValue([bar])} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const options = mockCreateChart.mock.calls[0][1];
  expect(options.timeScale.tickMarkFormatter(time, 0)).toBe("2027");
  expect(options.timeScale.tickMarkFormatter(time, 1)).toBe("Jan");
  expect(options.timeScale.tickMarkFormatter(time, 2)).toBe("Jan 1");
  expect(options.timeScale.tickMarkFormatter(time, 3)).toBe("00:00");
  expect(options.localization.timeFormatter(time)).toBe("Jan 1, 2027, 00:00");
});

it.each([false, true])("keeps UTC day, month, and year labels for daily candles (All=%s)", async all => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse("2027-01-02T12:00:00Z"));
  const time = Date.parse("2027-01-01T00:00:00Z") / 1000;
  const bar = { ...firstPage[0], time };
  const loadPage = jest.fn().mockResolvedValueOnce([bar]).mockResolvedValue([]);
  render(
    <PriceCandleChart
      {...props}
      interval={86400}
      daily
      all={all}
      loadPage={loadPage}
      loadAll={jest.fn().mockResolvedValue([bar])}
    />,
  );
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  const options = mockCreateChart.mock.calls[0][1];
  expect(options.timeScale.tickMarkFormatter(time, 0)).toBe("2027");
  expect(options.timeScale.tickMarkFormatter(time, 1)).toBe("Jan");
  expect(options.timeScale.tickMarkFormatter(time, 2)).toBe("Jan 1");
  expect(options.localization.timeFormatter(time)).toBe("Jan 1, 2027");
});

it("preserves candle positions, fractional zoom, and whitespace when older candles are prepended", async () => {
  const loadPage = jest.fn().mockResolvedValueOnce(firstPage).mockResolvedValueOnce(olderPage);
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  act(() => {
    mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -4.25, to: 9.75 });
  });
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(mockTimeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({ from: -3.25, to: 10.75 });
});

it("keeps a drag made during an in-flight refresh instead of following newly appended candles", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(300000000);
  const bar = { ...firstPage[1], time: 300000 };
  const next = { ...bar, time: 300300, close: 4, high: 4 };
  let finish!: (bars: PriceBar[]) => void;
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce([bar])
    .mockImplementationOnce(
      () =>
        new Promise<PriceBar[]>(resolve => {
          finish = resolve;
        }),
    );
  const { unmount } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  try {
    await act(async () => {});
    jest.setSystemTime(300300000);
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    mockTimeScale.getVisibleLogicalRange.mockReturnValue({ from: -12.5, to: -2.5 });
    await act(async () => {
      finish([bar, next]);
    });
    expect(mockCandles.update).toHaveBeenLastCalledWith({ time: 300300, open: 2, high: 4, low: 2, close: 4 });
    expect(mockTimeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({ from: -12.5, to: -2.5 });
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it("leaves zero-volume buckets empty without removing their price candles", async () => {
  const zero = { ...firstPage[0], volume: 0 };
  render(<PriceCandleChart {...props} loadPage={jest.fn().mockResolvedValue([zero, firstPage[1]])} />);
  await waitFor(() => expect(mockVolume.setData).toHaveBeenCalled());
  expect(mockVolume.setData).toHaveBeenLastCalledWith([
    { time: zero.time },
    expect.objectContaining({ time: firstPage[1].time, value: 4 }),
  ]);
  expect(mockCandles.setData).toHaveBeenLastCalledWith([
    { time: zero.time, open: 1, high: 2, low: 1, close: 2 },
    { time: firstPage[1].time, open: 2, high: 3, low: 2, close: 3 },
  ]);
});

it("does not lose an older-history request made while the latest candle is refreshing", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(300000000);
  const pending = Promise.withResolvers<PriceBar[]>();
  const recent = { ...firstPage[1], time: 300000 };
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce([recent])
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(olderPage);
  const { container, unmount } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  try {
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    act(() => {
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      mockCandles.barsInLogicalRange.mockReturnValueOnce({ barsBefore: 10 });
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: 0, to: 10 });
    });
    expect(loadPage).toHaveBeenCalledTimes(2);
    await act(async () => {
      pending.resolve([recent]);
    });
    expect(loadPage).toHaveBeenNthCalledWith(3, 273300, 282300);
    expect(mockCandles.setData).toHaveBeenLastCalledWith([
      { time: olderPage[0].time, open: 1, high: 1, low: 1, close: 1 },
      { time: recent.time, open: 2, high: 3, low: 2, close: 3 },
    ]);
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it("clears a live volume bar when its refreshed volume becomes zero", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(300000000);
  const recent = { ...firstPage[1], time: 300000 };
  const loadPage = jest
    .fn()
    .mockResolvedValueOnce([recent])
    .mockResolvedValueOnce([{ ...recent, volume: 0 }]);
  const { unmount } = render(<PriceCandleChart {...props} loadPage={loadPage} />);
  try {
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(mockCandles.applyOptions).toHaveBeenCalledTimes(1);
    expect(mockVolume.update).toHaveBeenLastCalledWith({ time: recent.time });
    expect(mockCandles.update).toHaveBeenLastCalledWith({ time: recent.time, open: 2, high: 3, low: 2, close: 3 });
  } finally {
    unmount();
    jest.useRealTimers();
  }
});

it.each([
  { interval: 86400, from: 20, requested: [30] },
  { interval: 86400, from: -65, requested: [30, 30, 30] },
  { interval: 3600, from: -65, requested: [65] },
  { interval: 3600, from: -130, requested: [120, 10] },
  { interval: 3600, from: -65, requested: [65, 65], gap: 76 },
])("fills history after one wheel gesture at logical index $from with interval $interval", async ({ interval, from, requested, gap }) => {
  const span = requested.reduce((sum, count) => sum + count, 0);
  // An empty page at the gap adds no candles but must not stop the fill.
  const skipped = gap === undefined ? 0 : requested[0];
  const added = span - skipped;
  jest.spyOn(Date, "now").mockReturnValue(200 * interval * 1000);
  jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
  let visible = { from: -120, to: 29 };
  mockTimeScale.getVisibleLogicalRange.mockImplementation(() => visible);
  mockTimeScale.setVisibleLogicalRange.mockImplementation(range => {
    window.requestAnimationFrame(() => {
      visible = range;
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](range);
    });
  });
  mockCandles.barsInLogicalRange.mockImplementation(range => ({ barsBefore: range.from }));
  const loadPage = jest.fn(async (start: number, end: number) =>
    gap !== undefined && start === gap * interval ? [] : Array.from({ length: (end - start) / interval }, (_, index) => ({
      ...firstPage[0],
      time: start + index * interval,
    })),
  );
  const { container, unmount } = render(<PriceCandleChart {...props} interval={interval} daily={interval === 86400} loadPage={loadPage} loadAll={async () => [{ ...firstPage[0], time: 0 }]} />);
  try {
    await waitFor(() => {
      expect(mockCandles.setData.mock.calls.at(-1)?.[0][0].time).toBe(141 * interval);
      expect(visible).toEqual({ from: 30, to: 61 });
    });
    const rendered = mockCandles.setData.mock.calls.at(-1)![0];
    expect(rendered[visible.from].time).toBe(171 * interval);
    expect(rendered).toHaveLength(60);
    await act(async () => {
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
    });
    const initialRequests = interval === 86400 ? 2 : 1;
    expect(loadPage).toHaveBeenCalledTimes(initialRequests);
    act(() => {
      visible = { from, to: 54 };
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
    });
    await waitFor(() => {
      expect(mockCandles.setData.mock.calls.at(-1)?.[0][0].time).toBe((141 - span) * interval);
      expect(visible).toEqual({ from: from + added, to: 54 + added });
    });
    expect(mockCandles.setData.mock.calls.at(-1)![0][visible.from].time).toBe((141 + from - skipped) * interval);
    await act(nextFrame);
    expect(loadPage.mock.calls.every(([start, end]) => end - start <= Math.min(120 * interval, 30 * 86400))).toBe(true);
    expect(loadPage.mock.calls.slice(initialRequests).map(([start, end]) => (end - start) / interval)).toEqual(requested);
  } finally {
    unmount();
    mockTimeScale.getVisibleLogicalRange.mockReset().mockReturnValue({ from: -4.25, to: 9.75 });
    mockTimeScale.setVisibleLogicalRange.mockReset();
    mockCandles.barsInLogicalRange.mockReset().mockReturnValue({ barsBefore: 10 });
  }
});

describe.each(["empty", "failed", "absent"])("with an %s boundary", outcome => {
  it.each([false, true])("loads one fill per gesture even when older pages contain candles (%s)", async nonEmpty => {
    const loadAll =
      outcome === "absent"
        ? undefined
        : jest.fn(async () => {
            if (outcome === "failed") throw new Error("offline");
            return [];
          });
    const loadPage = jest
      .fn(async (start: number) => (nonEmpty ? [{ ...firstPage[0], time: start }] : []))
      .mockResolvedValueOnce(firstPage);
    const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
    await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
    mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -1800 });
    for (const count of [4, 7]) {
      fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
      await act(async () => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -1800, to: 0 }));
      await act(nextFrame);
      expect(loadPage).toHaveBeenCalledTimes(count);
    }
    expect(mockCandles.setData).toHaveBeenCalledTimes(nonEmpty ? 3 : 1);
  });
});

it("requests history while the boundary loads and resumes an empty fill when it becomes known", async () => {
  const boundary = Promise.withResolvers<PriceBar[]>();
  const loadAll = jest.fn(() => boundary.promise);
  const loadPage = jest.fn(async (start: number) => {
    if (start === 282300) return firstPage;
    if (start > 255300) return [];
    return [{ ...firstPage[0], time: start }];
  });
  const { container, rerender } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  mockCandles.barsInLogicalRange.mockImplementation(() => ({ barsBefore: mockCandles.setData.mock.calls.length - 2 }));
  fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
  act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -1, to: 29 }));
  await act(nextFrame);
  expect(loadPage).toHaveBeenCalledTimes(2);
  await act(async () => boundary.resolve([{ ...firstPage[0], time: 2 * 86400 }]));
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  await act(nextFrame);
  expect(loadPage).toHaveBeenCalledTimes(4);
  rerender(<PriceCandleChart {...props} interval={3600} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(5));
  expect(loadPage.mock.calls.at(-1)).toEqual([2 * 86400, 302400]);
  expect(loadAll).toHaveBeenCalledTimes(1);
});

it.each(["empty", "error"])(
  "keeps the prepared chart usable when a buffer replenishment returns an %s page",
  async outcome => {
    jest.spyOn(Date, "now").mockReturnValue(200 * 86400 * 1000);
    let visible = { from: 0, to: 34 };
    mockTimeScale.getVisibleLogicalRange.mockImplementation(() => visible);
    mockTimeScale.setVisibleLogicalRange.mockImplementation(range => {
      visible = range;
      queueMicrotask(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](range));
    });
    mockCandles.barsInLogicalRange.mockImplementation(range => ({ barsBefore: range.from }));
    const initial = Array.from({ length: 30 }, (_, index) => ({ ...firstPage[0], time: (171 + index) * 86400 }));
    const buffer = Array.from({ length: 30 }, (_, index) => ({ ...firstPage[0], time: (141 + index) * 86400 }));
    const loadPage = jest
      .fn()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(buffer)
      .mockImplementation(async () => {
        if (outcome === "error") throw new Error("offline");
        return [];
      });
    const { container, unmount } = render(<PriceCandleChart {...props} interval={86400} daily loadPage={loadPage} />);
    try {
      await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
      act(() => {
        visible = { from: 20, to: 54 };
        fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
        mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
      });
      await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(3));
      await act(async () => {
        mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0](visible);
      });
      expect(loadPage).toHaveBeenCalledTimes(3);
      expect(screen.queryByRole("status", { name: props.loadingLabel })).not.toBeInTheDocument();
      expect(mockCandles.setData.mock.calls.at(-1)![0][0].time).toBe(141 * 86400);
    } finally {
      unmount();
      mockTimeScale.getVisibleLogicalRange.mockReset().mockReturnValue({ from: -4.25, to: 9.75 });
      mockTimeScale.setVisibleLogicalRange.mockReset();
    }
  },
);

it("does not expose an interactive daily chart until its initial history buffer has arrived", async () => {
  jest.spyOn(Date, "now").mockReturnValue(200 * 86400 * 1000);
  mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: 0 });
  const latest = Array.from({ length: 30 }, (_, index) => ({ ...firstPage[0], time: (171 + index) * 86400 }));
  const older = Array.from({ length: 30 }, (_, index) => ({ ...firstPage[0], time: (141 + index) * 86400 }));
  const pending = Promise.withResolvers<PriceBar[]>();
  const loadPage = jest.fn().mockResolvedValueOnce(latest).mockReturnValueOnce(pending.promise);
  const { unmount } = render(<PriceCandleChart {...props} interval={86400} daily loadPage={loadPage} />);
  try {
    await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status", { name: props.loadingLabel })).toBeInTheDocument();
    expect(mockCandles.setData).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve(older);
    });
    await waitFor(() => expect(screen.queryByRole("status", { name: props.loadingLabel })).not.toBeInTheDocument());
    const rendered = mockCandles.setData.mock.calls.at(-1)![0];
    expect(rendered).toHaveLength(60);
    expect(rendered[0].time).toBe(141 * 86400);
    expect(rendered[30].time).toBe(171 * 86400);
  } finally {
    unmount();
  }
});

it("stops after three consecutive empty requests and resumes from the same cursor on the next gesture", async () => {
  const now = 100 * 86400;
  jest.spyOn(Date, "now").mockReturnValue(now * 1000);
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: 86400 }]);
  const pageSize = 120 * props.interval;
  const initialStart = now - 59 * props.interval;
  const fourthPage = Promise.withResolvers<void>();
  const loadPage = jest.fn(async (start: number) => {
    const index = (initialStart - start) / pageSize;
    if (index === 4) await fourthPage.promise;
    return [0, 1, 4].includes(index) ? [{ ...firstPage[0], time: start }] : [];
  });
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  mockCandles.barsInLogicalRange.mockReturnValue({ barsBefore: -1800 });
  for (const expected of [7, 10]) {
    fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
    act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -1800, to: 0 }));
    if (expected === 7) {
      // Two trailing empty pages leave one request in the next fill.
      await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(5));
      await act(async () => fourthPage.resolve());
    }
    await waitFor(() => expect(loadPage.mock.calls.length).toBeGreaterThanOrEqual(expected + 1));
    await act(nextFrame);
    await act(nextFrame);
    expect(loadPage.mock.calls.slice(1)).toEqual(
      Array.from({ length: expected }, (_, i) => [initialStart - (i + 1) * pageSize, initialStart - i * pageSize]),
    );
  }
});

it("fills a large five-minute deficit with at most three concurrent requests", async () => {
  jest.spyOn(Date, "now").mockReturnValue(100 * 86400 * 1000);
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: 86400 }]);
  let active = 0;
  let peak = 0;
  const loadPage = jest.fn(async (start: number, end: number) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return Array.from({ length: (end - start) / props.interval }, (_, i) => ({
      ...firstPage[0],
      time: start + i * props.interval,
    }));
  });
  const { container } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  mockCandles.barsInLogicalRange.mockImplementation(() => ({
    barsBefore: mockCandles.setData.mock.calls.at(-1)![0].length - 1860,
  }));
  fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
  act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -1800, to: 0 }));
  await waitFor(() => expect(mockCandles.setData.mock.calls.at(-1)![0]).toHaveLength(1860));
  expect(peak).toBeLessThanOrEqual(3);
});

it.each(["gesture", "search"])(
  "renders older candles after a %s without waiting for a hung boundary lookup",
  async action => {
    jest.useFakeTimers();
    jest.setSystemTime(300000000);
    jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    const loadAll = jest.fn(() => new Promise<PriceBar[]>(() => {}));
    const loadPage = jest
      .fn()
      .mockResolvedValueOnce(action === "search" ? [] : firstPage)
      .mockResolvedValueOnce(olderPage)
      .mockResolvedValue([]);
    const { container, rerender, unmount } = render(
      <PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />,
    );
    try {
      await act(async () => {});
      if (action === "search") fireEvent.click(screen.getByRole("button", { name: props.searchOlderLabel }));
      else {
        mockCandles.barsInLogicalRange.mockImplementation(() => ({
          barsBefore: mockCandles.setData.mock.calls.length === 1 ? -30 : 0,
        }));
        fireEvent.wheel(container.querySelector(".price-chart-canvas")!);
        act(() => mockTimeScale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]({ from: -30, to: 0 }));
      }
      await act(async () => {});
      expect(loadPage).toHaveBeenCalledTimes(2);
      expect(mockCandles.setData.mock.calls.at(-1)?.[0][0].time).toBe(olderPage[0].time);
      await act(async () => jest.advanceTimersByTimeAsync(10100));
      expect(loadPage).toHaveBeenCalledTimes(2);
      rerender(<PriceCandleChart {...props} interval={3600} loadPage={loadPage} loadAll={loadAll} />);
      await act(async () => {});
      expect(loadAll).toHaveBeenCalledTimes(2);
    } finally {
      unmount();
      jest.useRealTimers();
    }
  },
);

it("retains a known boundary when All fails", async () => {
  const loadAll = jest
    .fn()
    .mockResolvedValueOnce([{ ...firstPage[0], time: 86400 }])
    .mockRejectedValue(new Error("offline"));
  const loadPage = jest.fn().mockResolvedValue(firstPage);
  const chart = <PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />;
  const { rerender } = render(chart);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  rerender(<PriceCandleChart {...props} daily all interval={86400} loadPage={loadPage} loadAll={loadAll} />);
  await screen.findByText(props.errorLabel);
  rerender(chart);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadAll).toHaveBeenCalledTimes(2);
});

it("keeps the initial candles when the client clock is behind the cached boundary", async () => {
  const loadAll = jest.fn().mockResolvedValue([{ ...firstPage[0], time: 4 * 86400 }]);
  const loadPage = jest.fn().mockResolvedValue(firstPage);
  const { rerender } = render(<PriceCandleChart {...props} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(1));
  rerender(<PriceCandleChart {...props} interval={3600} loadPage={loadPage} loadAll={loadAll} />);
  await waitFor(() => expect(mockCandles.setData).toHaveBeenCalledTimes(2));
  expect(loadPage).toHaveBeenLastCalledWith(86400, 302400);
  expect(screen.queryByText(props.emptyLabel)).not.toBeInTheDocument();
});
