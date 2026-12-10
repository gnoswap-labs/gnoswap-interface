import { render, screen } from "@testing-library/react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import SelectPair from "./SelectPair";

jest.mock("@components/common/select-pair-button/SelectPairButton", () => ({
  __esModule: true,
  default: ({ tradableOnly, excludeXgns }: { tradableOnly?: boolean; excludeXgns?: boolean }) => (
    <span data-testid="picker-policy">{`${!!tradableOnly}:${!!excludeXgns}`}</span>
  ),
}));

describe("SelectPair", () => {
  it("offers both pool pickers only tradable tokens and never xGNS", () => {
    render(
      <GnoswapThemeProvider>
        <SelectPair tokenA={null} tokenB={null} changeTokenA={jest.fn()} changeTokenB={jest.fn()} />
      </GnoswapThemeProvider>,
    );

    expect(screen.getAllByTestId("picker-policy").map(picker => picker.textContent)).toEqual(["true:true", "true:true"]);
  });
});
