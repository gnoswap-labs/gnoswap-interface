import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import ManagedPositionError from "./ManagedPositionError";

const mockMovePageWithPoolPath = jest.fn();
const mockMovePage = jest.fn();
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => "token-a:token-b:3000", movePageWithPoolPath: mockMovePageWithPoolPath, movePage: mockMovePage }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => ({
  "Error:issues": "Technical issues",
  "common:noDataFound": "No data found",
  "business:noPosition": "No Position",
  "Modal:connectWallet.tryAgain": "Try Again",
  "Error:goBackBtn": "Go Back",
}[key] || key) }) }));

const renderError = (status: "not-found" | "not-owner" | "wrong-pool" | "error", retry = jest.fn()) => {
  render(<GnoswapThemeProvider><ManagedPositionError status={status} retry={retry} /></GnoswapThemeProvider>);
  return retry;
};

it("shows a retryable lookup failure", () => {
  const retry = renderError("error");
  expect(screen.getByRole("alert")).toHaveTextContent("Technical issues");
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  expect(retry).toHaveBeenCalledTimes(1);
});

it.each([
  ["not-found", "No data found"],
  ["not-owner", "No Position"],
  ["wrong-pool", "No Position"],
] as const)("shows %s without offering a transaction", (status, message) => {
  renderError(status);
  expect(screen.getByRole("alert")).toHaveTextContent(message);
  fireEvent.click(screen.getByRole("button", { name: "Go Back" }));
  expect(mockMovePageWithPoolPath).toHaveBeenCalledWith("POOL", "token-a:token-b:3000");
});
