import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import React from "react";

import { initialPool, PoolModel } from "@models/pool/pool-model";
import { EarnState } from "@states/index";
import PoolAddIncentivizeContainer from "./PoolAddIncentivizeContainer";

let mockPath = "a";
let mockDetail: PoolModel | undefined;
let mockError = false;
const mockRetry = jest.fn();
const mockOpen = jest.fn();
const identity = <T,>(value: T) => value;

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ getPoolPath: () => mockPath }) }));
jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({ useGnotToGnot: () => ({ getGnotPath: identity }) }));
jest.mock("@hooks/token/data/use-token-amount-input", () => ({ useTokenAmountInput: () => ({ amount: "1", balance: "100" }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ updateTokenPrices: jest.fn(), walletBalances: {} }) }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ connected: true, isSwitchNetwork: false }) }));
jest.mock("@hooks/pool/ui/use-incentivize-pool-modal", () => ({ useIncentivizePoolModal: () => ({ openModal: mockOpen }) }));
jest.mock("@query/pools", () => ({
  useGetIncentiveCreationDeposit: () => ({ data: "0" }),
  useGetPoolDetailByPath: () => ({ data: mockDetail, isError: mockError, refetch: mockRetry }),
}));
jest.mock("../../components/pool-incentivize/PoolIncentivize", () => ({
  __esModule: true,
  default: ({ selectedPool, disableButton, handleConfirmIncentivize }: {
    selectedPool: PoolModel | null; disableButton: boolean; handleConfirmIncentivize: () => void;
  }) => <><div data-testid="selected">{selectedPool?.poolPath ?? "none"}</div><button disabled={disableButton} onClick={handleConfirmIncentivize}>submit</button></>,
}));

const pool = (path: string): PoolModel => ({ ...initialPool, id: path, poolPath: path });

describe("dedicated incentive pool", () => {
  beforeEach(() => {
    mockPath = "a";
    mockDetail = pool("a");
    mockError = false;
    mockOpen.mockClear();
    mockRetry.mockClear();
  });

  it("clears a manual selection and never submits the old pool during route changes, failure, and retry", () => {
    const store = createStore();
    store.set(EarnState.pool, pool("manual"));
    const view = () => <Provider store={store}><PoolAddIncentivizeContainer /></Provider>;
    const rendered = render(view());
    expect(store.get(EarnState.pool)?.poolPath).toBe("a");
    expect(screen.getByTestId("selected")).toHaveTextContent("a");

    mockPath = "b";
    rendered.rerender(view());
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
    expect(store.get(EarnState.pool)).toBeNull();
    expect(screen.getByRole("button", { name: "submit" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "submit" }));
    expect(mockOpen).not.toHaveBeenCalled();

    mockDetail = undefined;
    mockError = true;
    rendered.rerender(view());
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
    expect(store.get(EarnState.pool)).toBeNull();

    mockError = false;
    mockDetail = pool("b");
    rendered.rerender(view());
    expect(screen.getByTestId("selected")).toHaveTextContent("b");
    expect(store.get(EarnState.pool)?.poolPath).toBe("b");
    fireEvent.click(screen.getByRole("button", { name: "submit" }));
    expect(mockOpen).toHaveBeenCalledTimes(1);
  });
});
