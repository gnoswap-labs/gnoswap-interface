import { fireEvent, render, screen } from "@testing-library/react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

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

it("snaps a valid input to a tick and selects the custom range", () => {
  const { input, changePrice, setIsChangeMinMax, onSelectCustomRange } = renderPriceSteps();

  fireEvent.change(input, { target: { value: "1.2" } });
  fireEvent.blur(input);

  expect(changePrice).toHaveBeenCalledTimes(1);
  expect(changePrice.mock.calls[0][0]).toBeCloseTo(Math.pow(1.0001, 1800), 10);
  expect(setIsChangeMinMax).toHaveBeenCalledWith(true);
  expect(onSelectCustomRange).toHaveBeenCalledTimes(1);
});
