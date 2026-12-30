import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

import {
  readPendingBroadcasts,
  writePendingBroadcasts,
} from "@common/clients/wallet-client/adena-mobile/pending-broadcasts";
import { REPOSITION_CONFIRMATION_PENDING } from "@constants/reposition.constant";
import { initialPool } from "@models/pool/pool-model";
import RepositionBroadcastProgress from "./RepositionBroadcastProgress";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("./RepositionBroadcastProgressState", () =>
  function MockRepositionBroadcastProgressState({ state, retry }: { state: string; retry: () => void }) {
    return (
      <div>
        <span>{state}</span>
        {(state === "FAIL" || state === "REJECTED") && <button onClick={retry}>Retry</button>}
      </div>
    );
  },
);
jest.mock("./RepositionBroadcastProgress.styles", () => ({
  RepositionBroadcastProgressWrapper: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

const tokenA = { ...initialPool.tokenA, symbol: "A" };
const tokenB = { ...initialPool.tokenB, symbol: "B" };
const response = { code: 0, status: "success", type: "success", message: "", data: { hash: "tx" } };

describe("RepositionBroadcastProgress", () => {
  it("waits for the previous confirmed transaction and stops when the swap is rejected", async () => {
    let resolveRemoval: (value: typeof response | null) => void = () => undefined;
    const removal = new Promise<typeof response | null>(resolve => (resolveRemoval = resolve));
    const removePosition = jest.fn(() => removal);
    const swapRemainToken = jest.fn().mockResolvedValue({ ...response, code: 4000, data: null });
    const reposition = jest.fn();
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap={false}
      closeModal={jest.fn()}
      removePosition={removePosition}
      swapRemainToken={swapRemainToken}
      reposition={reposition}
    />);
    await waitFor(() => expect(removePosition).toHaveBeenCalledTimes(1));
    expect(swapRemainToken).not.toHaveBeenCalled();
    await act(async () => { resolveRemoval(response); });
    await waitFor(() => expect(screen.getByText("REJECTED")).toBeInTheDocument());
    expect(swapRemainToken).toHaveBeenCalledTimes(1);
    expect(reposition).not.toHaveBeenCalled();
  });

  it("passes the confirmed swap amount to the add leg", async () => {
    const reposition = jest.fn().mockResolvedValue(response);
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap={false}
      closeModal={jest.fn()}
      removePosition={jest.fn().mockResolvedValue(response)}
      swapRemainToken={jest.fn().mockResolvedValue({
        ...response,
        data: { hash: "swap", resultToken: tokenB, resultAmount: "2.345678" },
      })}
      reposition={reposition}
    />);
    await waitFor(() => expect(reposition).toHaveBeenCalledWith(tokenB, "2.345678"));
  });

  it("does not retry or add after a confirmed swap with an unavailable receipt", async () => {
    const reposition = jest.fn();
    const swapRemainToken = jest.fn().mockResolvedValue({
      ...response,
      data: { hash: "swap", resultToken: tokenB, resultAmount: null },
    });
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap={false}
      closeModal={jest.fn()}
      removePosition={jest.fn().mockResolvedValue(response)}
      swapRemainToken={swapRemainToken}
      reposition={reposition}
    />);
    await waitFor(() => expect(screen.getByText("CONFIRMED_NO_RECEIPT")).toBeInTheDocument());
    expect(swapRemainToken).toHaveBeenCalledTimes(1);
    expect(reposition).not.toHaveBeenCalled();
  });

  it("does not start an add when confirmation of a skipped-swap removal fails", async () => {
    const removePosition = jest.fn().mockResolvedValue(null);
    const swapRemainToken = jest.fn();
    const reposition = jest.fn();
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap
      closeModal={jest.fn()}
      removePosition={removePosition}
      swapRemainToken={swapRemainToken}
      reposition={reposition}
    />);
    await waitFor(() => expect(screen.getByText("FAIL")).toBeInTheDocument());
    expect(swapRemainToken).not.toHaveBeenCalled();
    expect(reposition).not.toHaveBeenCalled();
  });

  it.each(["remove", "swap", "add"])("does not retry or advance after %s confirmation times out", async step => {
    const pending = { ...response, code: 4001, type: REPOSITION_CONFIRMATION_PENDING, status: "pending" };
    const removePosition = jest.fn().mockResolvedValue(step === "remove" ? pending : response);
    const swapRemainToken = jest.fn().mockResolvedValue(step === "swap" ? pending : {
      ...response,
      data: { hash: "swap", resultToken: tokenB, resultAmount: "2.345678" },
    });
    const reposition = jest.fn().mockResolvedValue(pending);
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap={false}
      closeModal={jest.fn()}
      removePosition={removePosition}
      swapRemainToken={swapRemainToken}
      reposition={reposition}
    />);

    expect(await screen.findByText("CONFIRMATION_PENDING")).toBeInTheDocument();
    expect(screen.queryByText("Retry")).not.toBeInTheDocument();
    expect(removePosition).toHaveBeenCalledTimes(1);
    expect(swapRemainToken).toHaveBeenCalledTimes(step === "remove" ? 0 : 1);
    expect(reposition).toHaveBeenCalledTimes(step === "add" ? 1 : 0);
  });

  it("forgets an unknown outcome it showed once it is closed, but not one that arrives after", async () => {
    writePendingBroadcasts(["shown", "late"]);
    const unknown = { ...response, code: 9001, type: REPOSITION_CONFIRMATION_PENDING, status: "pending" };
    let answerLate: (value: typeof unknown & { pendingBroadcastId: string }) => void = () => undefined;
    const late = new Promise<typeof unknown & { pendingBroadcastId: string }>(resolve => (answerLate = resolve));
    const props = {
      tokenA,
      tokenB,
      swapAtoB: true,
      isSkipSwap: false,
      closeModal: jest.fn(),
      swapRemainToken: jest.fn(),
      reposition: jest.fn(),
    };
    const shown = render(<RepositionBroadcastProgress
      {...props}
      removePosition={jest.fn().mockResolvedValue({ ...unknown, pendingBroadcastId: "shown" })}
    />);
    expect(await screen.findByText("CONFIRMATION_PENDING")).toBeInTheDocument();
    expect(readPendingBroadcasts()).toEqual(["shown", "late"]);

    shown.unmount();
    expect(readPendingBroadcasts()).toEqual(["late"]);

    const closedEarly = render(<RepositionBroadcastProgress {...props} removePosition={jest.fn(() => late)} />);
    closedEarly.unmount();
    await act(async () => answerLate({ ...unknown, pendingBroadcastId: "late" }));
    expect(readPendingBroadcasts()).toEqual(["late"]);
  });

  it.each([true, false])("retries only a failed add after confirmed removal (skip swap: %s)", async isSkipSwap => {
    const removePosition = jest.fn().mockResolvedValue(response);
    const swapRemainToken = jest.fn().mockResolvedValue({
      ...response,
      data: { hash: "swap", resultToken: tokenB, resultAmount: "2.345678" },
    });
    const reposition = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(response);
    render(<RepositionBroadcastProgress
      tokenA={tokenA}
      tokenB={tokenB}
      swapAtoB
      isSkipSwap={isSkipSwap}
      closeModal={jest.fn()}
      removePosition={removePosition}
      swapRemainToken={swapRemainToken}
      reposition={reposition}
    />);

    await waitFor(() => expect(screen.getByText("FAIL")).toBeInTheDocument());
    expect(reposition).toHaveBeenCalledTimes(1);
    expect(removePosition).toHaveBeenCalledTimes(1);
    expect(swapRemainToken).toHaveBeenCalledTimes(isSkipSwap ? 0 : 1);

    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => expect(reposition).toHaveBeenCalledTimes(2));
    expect(removePosition).toHaveBeenCalledTimes(1);
    expect(swapRemainToken).toHaveBeenCalledTimes(isSkipSwap ? 0 : 1);
    expect(reposition).toHaveBeenNthCalledWith(1, isSkipSwap ? null : tokenB, isSkipSwap ? null : "2.345678");
    expect(reposition).toHaveBeenNthCalledWith(2, isSkipSwap ? null : tokenB, isSkipSwap ? null : "2.345678");
  });
});
