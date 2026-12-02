import React from "react";
import { render, screen } from "@testing-library/react";

import { Document } from "src/types/transaction-messages.types";
import TransactionApprovalModalContainer from "./TransactionApprovalModalContainer";

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ isSwitchNetwork: false, walletType: { type: "SOCIAL_WALLET" }, connected: true }),
}));
jest.mock("@query/token", () => ({ useGetTokenPrices: () => ({ data: { usd: "1.23" } }) }));
jest.mock("@components/common/transaction-approval-modal/TransactionApprovalModal", () => ({
  __esModule: true,
  default: ({ gasFee }: { gasFee: { amount: string; amountRaw: string; usdValue: string } }) => (
    <div data-testid="fee">{`${gasFee.amount}|${gasFee.amountRaw}|${gasFee.usdValue}`}</div>
  ),
}));

describe("TransactionApprovalModalContainer", () => {
  it("shows a large exact fee without converting it through a number", () => {
    const document: Document = {
      chain_id: "test",
      account_number: "1",
      sequence: "2",
      fee: { amount: [{ amount: "9007199254740993", denom: "ugnot" }], gas: "1000000" },
      msgs: [
        {
          type: "/bank.MsgSend",
          value: { from_address: "g1sender", to_address: "g1receiver", amount: "1ugnot" },
        },
      ],
      memo: "",
    };
    render(<TransactionApprovalModalContainer document={document} onApprove={jest.fn()} onReject={jest.fn()} />);
    expect(screen.getByTestId("fee").textContent).toBe("9007199254.740993|9007199254740993|11078855083.33");
  });
});
