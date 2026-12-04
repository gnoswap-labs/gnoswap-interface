import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import RepositionBroadcastProgressState from "./RepositionBroadcastProgressState";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ isMobile: false }) }));
jest.mock("./RepositionBroadcastProgressState.styles", () => ({
  RepositionBroadcastProgressStateWrapper: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

test.each([
  ["CONFIRMED_NO_RECEIPT", "swapConfirmedNoReceipt"],
  ["CONFIRMATION_PENDING", "confirmationPending"],
] as const)("%s offers exit rather than resubmission", (state, messageKey) => {
  const retry = jest.fn();
  const exit = jest.fn();
  render(<RepositionBroadcastProgressState state={state} retry={retry} exit={exit} />);
  expect(screen.getByText(`Reposition:repos.status.${messageKey}`, { exact: false })).toBeInTheDocument();
  expect(screen.queryByText("Reposition:repos.action.retry")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Reposition:repos.action.exit"));
  expect(exit).toHaveBeenCalledTimes(1);
  expect(retry).not.toHaveBeenCalled();
});
