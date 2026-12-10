import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";

import PoolListTable from "./PoolListTable";

jest.mock("./pool-info/PoolInfo", () => ({ __esModule: true, default: () => null }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@components/common/tooltip/Tooltip", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe("PoolListTable", () => {
  it("shows an actionable error rather than an empty or loading table", () => {
    const onRetry = jest.fn();
    render(
      <GnoswapThemeProvider>
        <PoolListTable
          pools={[]}
          isFetched={false}
          isError
          onRetry={onRetry}
          sortOption={undefined}
          sort={jest.fn()}
          isSortOption={() => false}
          routeItem={jest.fn()}
          themeKey="dark"
          breakpoint={DEVICE_TYPE.WEB}
        />
      </GnoswapThemeProvider>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    expect(screen.queryByText("Earn:poolList.noPool")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
