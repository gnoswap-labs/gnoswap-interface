import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { initialPool } from "@models/pool/pool-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { QUERY_KEY } from "@query/query-keys";
import UnstakePositionContainer from "./UnstakePositionContainer";

const getPositions = jest.fn();
const getPoolDetail = jest.fn();
const openModal = jest.fn();
let mockAddress = "caller";
let mockPoolPath = "pool";
let mockPositionId: string | null = "42";
let mockConnected = true;

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    positionRepository: { getAllPositionsByAddress: getPositions },
    poolRepository: { getPoolDetailByPoolPath: getPoolDetail },
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: mockConnected, account: mockConnected ? { address: mockAddress } : undefined, currentChainId: "test" }),
}));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getPoolPath: () => mockPoolPath, getPositionId: () => mockPositionId }),
}));
jest.mock("@hooks/pool/ui/use-unstake-position-modal", () => ({
  useUnstakePositionModal: () => ({ openModal }),
}));
jest.mock("react-i18next", () => jest.requireActual("@test/tx-flow").i18n());
jest.mock("../../components/unstake-liquidity/select-liquidity/select-liquidity-item/SelectLiquidityItem", () => ({
  __esModule: true,
  default: ({ position, checkedList, onCheckedItem, disabled }: {
    position: { id: number };
    checkedList: number[];
    onCheckedItem: (checked: boolean, id: number) => void;
    disabled: boolean;
  }) => (
    <li>
      position {position.id}
      <button
        type="button"
        aria-label={`select position ${position.id}`}
        aria-pressed={checkedList.includes(position.id)}
        disabled={disabled}
        onClick={() => onCheckedItem(!checkedList.includes(position.id), position.id)}
      />
    </li>
  ),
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
  return { ...render(<UnstakePositionContainer />, { wrapper: Wrapper }), client };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAddress = "caller";
  mockPoolPath = "pool";
  mockPositionId = "42";
  mockConnected = true;
  getPositions.mockResolvedValue({ positions: [position], totalCount: 1 });
  getPoolDetail.mockResolvedValue(pool);
});

it("does not wait for positions while disconnected", () => {
  mockConnected = false;
  mount();

  expect(screen.getByText("business:noPosition")).toBeVisible();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(getPositions).not.toHaveBeenCalled();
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

it("keeps a loaded row visible with a non-blocking retry after a background detail failure", async () => {
  const { client } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  getPoolDetail.mockRejectedValueOnce(new Error("refresh failed"));
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.poolDetail, "test", "pool"], exact: true }); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.getByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(openModal).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("clears the selection when account and pool change, and disables select-all while loading", async () => {
  mockPositionId = null;
  const { rerender } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { hidden: true }));
  expect(screen.getByRole("button", { name: "UnstakePosition:title" })).toBeEnabled();

  const next = Promise.withResolvers<{ positions: typeof position[]; totalCount: number }>();
  getPositions.mockReturnValueOnce(next.promise);
  mockAddress = "other";
  mockPoolPath = "other-pool";
  rerender(<UnstakePositionContainer />);
  expect(screen.queryByText("position 42")).not.toBeInTheDocument();
  expect(screen.getByRole("checkbox", { hidden: true })).toBeDisabled();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();

  getPoolDetail.mockResolvedValue({ ...pool, poolPath: "other-pool" });
  await act(async () => { next.resolve({ positions: [{ ...position, poolPath: "other-pool" }], totalCount: 1 }); });
  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("checkbox", { hidden: true })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(openModal).not.toHaveBeenCalled();
});

it("removes a disappeared position from the selection while retaining eligible selections", async () => {
  mockPositionId = null;
  getPositions.mockResolvedValue({ positions: [position, { ...position, id: 43, lpTokenId: "43" }], totalCount: 2 });
  const { client } = mount();
  expect(await screen.findByText("position 43")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { hidden: true }));
  expect(screen.getByRole("button", { name: "UnstakePosition:title" })).toBeEnabled();

  getPositions.mockResolvedValue({ positions: [position], totalCount: 1 });
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  await waitFor(() => expect(screen.queryByText("position 43")).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("discards an ineligible link ID so another position can be selected", async () => {
  mockPositionId = "999";
  mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "select position 42" }));
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("clears a selected ID after a successful empty refresh even if the position later returns", async () => {
  const { client } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  getPositions.mockResolvedValueOnce({ positions: [], totalCount: 0 });
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  expect(await screen.findByText("business:noPosition")).toBeVisible();
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
});

it("preserves a selection during a pending and failed refresh and restores it on recovery", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const { client } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  const refresh = Promise.withResolvers<{ positions: typeof position[]; totalCount: number }>();
  getPositions.mockReturnValueOnce(refresh.promise);
  let request: Promise<unknown>;
  act(() => { request = client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  await waitFor(() => expect(screen.getByRole("button", { name: "select position 42" })).toBeDisabled());
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  await act(async () => { refresh.reject(new Error("refresh failed")); await request; });
  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
  consoleError.mockRestore();
});

it("retains the deep-linked selection when a missing pool detail becomes available", async () => {
  getPoolDetail.mockRejectedValueOnce(
    Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } }),
  );
  mount();

  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByRole("button", { name: "UnstakePosition:title" })).not.toBeInTheDocument();
  expect(openModal).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  expect(await screen.findByText("position 42")).toBeVisible();
  expect(getPoolDetail).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("removes a genuinely absent selection while its pool detail is missing", async () => {
  getPoolDetail.mockRejectedValueOnce(
    Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } }),
  );
  const { client, rerender } = mount();
  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");

  getPositions.mockResolvedValueOnce({ positions: [], totalCount: 0 });
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  rerender(<UnstakePositionContainer />);
  expect(await screen.findByText("business:noPosition")).toBeVisible();
  await act(async () => { await client.refetchQueries({ queryKey: [QUERY_KEY.positions] }); });
  rerender(<UnstakePositionContainer />);

  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(openModal).not.toHaveBeenCalled();
});

it("restores a manually selected position after its pool detail temporarily disappears", async () => {
  mockPositionId = null;
  const { client } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "select position 42" }));
  expect(screen.getByRole("button", { name: "UnstakePosition:title" })).toBeEnabled();

  getPoolDetail.mockRejectedValueOnce(
    Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } }),
  );
  await act(async () => { await client.resetQueries({ queryKey: [QUERY_KEY.poolDetail, "test", "pool"], exact: true }); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");
  expect(screen.queryByRole("button", { name: "UnstakePosition:title" })).not.toBeInTheDocument();
  expect(openModal).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "UnstakePosition:title" }));
  expect(openModal).toHaveBeenCalledTimes(1);
});

it("does not carry a missing-detail selection into a different account", async () => {
  mockPositionId = null;
  const { client, rerender } = mount();
  expect(await screen.findByText("position 42")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "select position 42" }));

  getPoolDetail.mockRejectedValueOnce(
    Object.assign(new Error("not found"), { isAxiosError: true, response: { status: 404 } }),
  );
  await act(async () => { await client.resetQueries({ queryKey: [QUERY_KEY.poolDetail, "test", "pool"], exact: true }); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Error:issues");

  const next = Promise.withResolvers<{ positions: typeof position[]; totalCount: number }>();
  getPositions.mockReturnValueOnce(next.promise);
  mockAddress = "other";
  rerender(<UnstakePositionContainer />);
  await act(async () => { next.resolve({ positions: [position], totalCount: 1 }); });

  expect(await screen.findByText("position 42")).toBeVisible();
  expect(screen.getByRole("button", { name: "select position 42" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "UnstakePosition:btn.selectPosi" })).toBeDisabled();
  expect(openModal).not.toHaveBeenCalled();
});
