import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { TOKEN_TYPE } from "@containers/token-list-container/TokenListContainer";
import { DEVICE_TYPE } from "@styles/media";
import TokenListHeader from "./TokenListHeader";

jest.mock("next-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: jest.fn(),
  makeMsgSendMessage: jest.fn(),
  TransactionBuilder: jest.fn(),
}));

const renderHeader = (overrides: Partial<React.ComponentProps<typeof TokenListHeader>> = {}) => {
  const props: React.ComponentProps<typeof TokenListHeader> = {
    tokenType: TOKEN_TYPE.ALL,
    changeTokenType: jest.fn(),
    search: jest.fn(),
    keyword: "",
    breakpoint: DEVICE_TYPE.MOBILE,
    showUnverifiedTokens: false,
    toggleShowUnverifiedTokens: jest.fn(),
    ...overrides,
  };
  const renderWithProps = (keyword: string) => (
    <JotaiProvider>
      <GnoswapThemeProvider>
        <TokenListHeader {...props} keyword={keyword} />
      </GnoswapThemeProvider>
    </JotaiProvider>
  );
  return { ...render(renderWithProps(props.keyword)), renderWithProps };
};

describe("TokenListHeader mobile search", () => {
  it("opens on search and closes on the first outside pointer when empty", () => {
    renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Main:search" }));
    const input = screen.getByPlaceholderText("Main:search");
    fireEvent.pointerDown(input);
    expect(input).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByPlaceholderText("Main:search")).not.toBeInTheDocument();
  });

  it("keeps a nonempty search open outside and does not close when cleared while typing", () => {
    const { rerender, renderWithProps } = renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Main:search" }));
    rerender(renderWithProps("GNS"));
    fireEvent.pointerDown(document.body);
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();
    rerender(renderWithProps(""));
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByPlaceholderText("Main:search")).not.toBeInTheDocument();
  });
});
