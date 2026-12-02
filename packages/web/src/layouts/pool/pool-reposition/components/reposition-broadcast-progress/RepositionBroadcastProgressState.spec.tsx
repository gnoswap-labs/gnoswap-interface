import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import RepositionBroadcastProgressState from "./RepositionBroadcastProgressState";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ isMobile: false }) }));
jest.mock("./RepositionBroadcastProgressState.styles", () => ({
  RepositionBroadcastProgressStateWrapper: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

test("a confirmed swap without a usable receipt offers exit rather than a second swap", () => {
  const retry = jest.fn();
  const exit = jest.fn();
  render(<RepositionBroadcastProgressState state="CONFIRMED_NO_RECEIPT" retry={retry} exit={exit} />);
  expect(screen.getByText("Reposition:repos.status.swapConfirmedNoReceipt", { exact: false })).toBeInTheDocument();
  expect(screen.queryByText("Reposition:repos.action.retry")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Reposition:repos.action.exit"));
  expect(exit).toHaveBeenCalledTimes(1);
  expect(retry).not.toHaveBeenCalled();
});
