import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import TokenListHeader from "./TokenListHeader";
import { TOKEN_TYPE } from "@components/home/token-list/token-list.types";
import { DEVICE_TYPE } from "@styles/media";
import React from "react";

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const renderHeader = (overrides: Partial<React.ComponentProps<typeof TokenListHeader>> = {}) => {
  const props: React.ComponentProps<typeof TokenListHeader> = {
    tokenType: TOKEN_TYPE.ALL,
    changeTokenType: jest.fn(),
    search: jest.fn(),
    keyword: "",
    breakpoint: DEVICE_TYPE.WEB,
    showUnverifiedTokens: false,
    toggleShowUnverifiedTokens: jest.fn(),
    ...overrides,
  };

  return render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <TokenListHeader {...props} />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );
};

describe("TokenListHeader Component", () => {
  it("renders search input directly on desktop", () => {
    renderHeader({ breakpoint: DEVICE_TYPE.WEB });
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();
  });

  it("opens mobile search on icon click and closes on a single outside click when keyword is empty", () => {
    const { container } = renderHeader({ breakpoint: DEVICE_TYPE.MOBILE });
    expect(screen.queryByPlaceholderText("Main:search")).not.toBeInTheDocument();

    fireEvent.click(container.querySelector(".icon-wrap")!);
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByPlaceholderText("Main:search")).not.toBeInTheDocument();
  });

  it("keeps mobile search open when clearing keyword while typing or clicking outside with a non-empty keyword", () => {
    const { container, rerender } = renderHeader({ breakpoint: DEVICE_TYPE.MOBILE, keyword: "" });
    fireEvent.click(container.querySelector(".icon-wrap")!);
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();

    const rerenderWithKeyword = (keyword: string) =>
      rerender(
        <JotaiProvider>
          <GnoswapThemeProvider>
            <TokenListHeader
              tokenType={TOKEN_TYPE.ALL}
              changeTokenType={jest.fn()}
              search={jest.fn()}
              keyword={keyword}
              breakpoint={DEVICE_TYPE.MOBILE}
              showUnverifiedTokens={false}
              toggleShowUnverifiedTokens={jest.fn()}
            />
          </GnoswapThemeProvider>
        </JotaiProvider>,
      );

    rerenderWithKeyword("GNS");
    fireEvent.mouseDown(document.body);
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();

    // Clearing the input back to "" while typing must not unmount the input.
    rerenderWithKeyword("");
    expect(screen.getByPlaceholderText("Main:search")).toBeInTheDocument();
  });
});
