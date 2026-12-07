import { render, screen } from "@testing-library/react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import TokenDescription from "./TokenDescription";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, options?: { name: string }) => options?.name ?? key }),
}));

it.each([
  ["xGNS", "", "xGNS"],
  ["GnoSwap", "GNS", "GnoSwap (GNS)"],
])("formats the About heading for %s", (tokenName, tokenSymbol, heading) => {
  render(
    <TokenDescription
      tokenName={tokenName}
      tokenSymbol={tokenSymbol}
      content=""
      links={{}}
      loading={false}
      copied={false}
      copyClick={jest.fn()}
      path=""
    />,
    { wrapper: GnoswapThemeProvider },
  );
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
});
