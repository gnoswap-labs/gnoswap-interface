import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import UnstakePositionContainer from "./UnstakePositionContainer";

const getPositions = jest.fn();
const getPoolDetail = jest.fn();
const openModal = jest.fn();

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { getAllPositionsByAddress: getPositions },
    poolRepository: { getPoolDetailByPoolPath: getPoolDetail },
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: true, account: { address: "caller" }, currentChainId: "test" }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => "pool", getPositionId: () => "42" }),
}));
jest.mock("@hooks/pool/ui/use-unstake-position-modal", () => ({
  useUnstakePositionModal: () => ({ openModal }),
}));
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("../../components/unstake-liquidity/select-liquidity/select-liquidity-item/SelectLiquidityItem", () => ({
  __esModule: true,
  default: () => <li>position 42</li>,
}));
jest.mock("../../components/unstake-liquidity/select-unstake-result/SelectUnstakeResult", () => ({
  __esModule: true,
  default: () => null,
}));

const position = { id: 42, lpTokenId: "42", poolPath: "pool", staked: true };
const pool = { ...initialPool, poolPath: "pool" };

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>
      <GnoswapThemeProvider>{children}</GnoswapThemeProvider>
    </QueryClientProvider>
  );
  return render(<UnstakePositionContainer />, { wrapper: Wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  getPositions.mockResolvedValue({ positions: [position], totalCount: 1 });
  getPoolDetail.mockResolvedValue(pool);
});

it("shows a retryable detail failure instead of an empty position and restores the form after retry", async () => {
  getPoolDetail.mockRejectedValueOnce(new Error("detail unavailable"));
  mount();

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByText("business:noPosition")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "UnstakePosition:title" })).not.toBeInTheDocument();
  expect(openModal).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  expect(await screen.findByText("position 42")).toBeVisible();
  const submit = screen.getByRole("button", { name: "UnstakePosition:title" });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  expect(openModal).toHaveBeenCalledTimes(1);
  expect(getPoolDetail).toHaveBeenCalledTimes(2);
});

it("shows a retryable position-list failure without allowing submission", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  getPositions.mockRejectedValueOnce(new Error("positions unavailable"));
  mount();

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByText("business:noPosition")).not.toBeInTheDocument();
  expect(openModal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "UnstakePosition:title" })).toBeEnabled();
  jest.restoreAllMocks();
});

it("renders a healthy selected position and permits unstaking", async () => {
  mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("shows empty only after a successful empty response and disables unstaking", async () => {
  const { promise, resolve } = Promise.withResolvers<{ positions: never[]; totalCount: number }>();
  getPositions.mockReturnValueOnce(promise);
  mount();
  expect(screen.queryByText("business:noPosition")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  resolve({ positions: [], totalCount: 0 });
  expect(await screen.findByText("business:noPosition")).toBeVisible();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(getPoolDetail).not.toHaveBeenCalled();
  await waitFor(() => expect(openModal).not.toHaveBeenCalled());
});
