import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SwapFeeTierMaxPriceRangeMap } from "@constants/option.constant";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { findNearPrice } from "@utils/swap-utils";

import PriceSteps, { PriceStepsProps } from "./PriceSteps";

function renderPriceSteps(overrides: Partial<PriceStepsProps> = {}) {
  const changePrice = jest.fn();
  const setIsChangeMinMax = jest.fn();
  const onSelectCustomRange = jest.fn();
  render(
    <GnoswapThemeProvider>
      <PriceSteps
        title="Min Price"
        token0Symbol="GNOT"
        token1Symbol="GNS"
        current={1}
        feeTier="FEE_3000"
        tickSpacing={60}
        selectedFullRange
        onSelectCustomRange={onSelectCustomRange}
        changePrice={changePrice}
        increase={jest.fn()}
        decrease={jest.fn()}
        setIsChangeMinMax={setIsChangeMinMax}
        {...overrides}
      />
    </GnoswapThemeProvider>,
  );
  return { input: screen.getByRole<HTMLInputElement>("textbox"), changePrice, setIsChangeMinMax, onSelectCustomRange };
}

it.each(["", ".", "1.2.3"])("restores the current price after blurring an invalid value %j", value => {
  const { input, changePrice, setIsChangeMinMax, onSelectCustomRange } = renderPriceSteps();
  const initialValue = input.value;

  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);

  expect(input.value).toBe(initialValue);
  expect(changePrice).not.toHaveBeenCalled();
  expect(setIsChangeMinMax).not.toHaveBeenCalled();
  expect(onSelectCustomRange).not.toHaveBeenCalled();
});

it.each(["-1", "1,25", "1e2"])("rejects unsupported pasted text %j without changing the range", async value => {
  const user = userEvent.setup();
  const { input, changePrice, setIsChangeMinMax, onSelectCustomRange } = renderPriceSteps({ current: 2 });
  const initialValue = input.value;

  await user.click(input);
  input.select();
  await act(async () => {
    await user.paste(value);
    await user.tab();
  });

  expect(input.value).toBe(initialValue);
  expect(changePrice).not.toHaveBeenCalled();
  expect(setIsChangeMinMax).not.toHaveBeenCalled();
  expect(onSelectCustomRange).not.toHaveBeenCalled();
});

it("snaps a finite decimal larger than Number.MAX_VALUE to the fee-tier upper boundary", () => {
  const { input, changePrice } = renderPriceSteps();
  const { maxPrice } = SwapFeeTierMaxPriceRangeMap.FEE_3000;

  fireEvent.change(input, { target: { value: "9".repeat(309) } });
  fireEvent.blur(input);

  expect(changePrice).toHaveBeenCalledWith(findNearPrice(maxPrice, 60));
});

it("snaps a valid input to a tick and selects the custom range", () => {
  const { input, changePrice, setIsChangeMinMax, onSelectCustomRange } = renderPriceSteps();

  fireEvent.change(input, { target: { value: "1.2" } });
  fireEvent.blur(input);

  expect(changePrice).toHaveBeenCalledTimes(1);
  expect(changePrice.mock.calls[0][0]).toBeCloseTo(Math.pow(1.0001, 1800), 10);
  expect(setIsChangeMinMax).toHaveBeenCalledWith(true);
  expect(onSelectCustomRange).toHaveBeenCalledTimes(1);
});
