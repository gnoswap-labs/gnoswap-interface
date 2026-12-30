import { parseTransactionResponse } from "@common/clients/wallet-client/adena/adena-client.util";
import { ERROR_VALUE } from "@common/errors/adena";

import { sendGuardedTransaction } from "./transaction-utils";
import { toTxOutcome } from "./tx-outcome";

type WalletResponse = Parameters<typeof parseTransactionResponse>[0];
const parse = (response: object) => parseTransactionResponse(response as WalletResponse);

describe("toTxOutcome", () => {
  const txHash = "0123456789ABCDEF".repeat(4);
  // Adena SDK WalletMessageInfo.TRANSACTION_SUCCESS
  const success = { code: 0, status: "success", type: "TRANSACTION_SUCCESS", message: "Transaction successful." };
  // Sync broadcast data from tm2-js-client adaptBroadcastTxSyncResponse
  const sync = { hash: txHash, data: null, Log: "", error: null };
  // Adena extension DoContract data, see AdenaSendTransactionSuccessResponse
  const responseBase = { Error: null, Data: btoa("(\"ok\" string)"), Events: [], Log: "", Info: "" };
  const commit = { hash: txHash, height: "1", deliver_tx: { ResponseBase: responseBase } };
  const failed = {
    code: ERROR_VALUE.TRANSACTION_FAILED.status,
    status: "failure",
    type: ERROR_VALUE.TRANSACTION_FAILED.type,
    message: "out of gas",
  };

  it.each([
    ["SDK sync success", parse({ ...success, data: sync }), { kind: "success", txHash }],
    ["extension deliver_tx success", parse({ ...success, data: commit }), { kind: "success", txHash }],
    ["success without a hash", parse({ ...success, data: { ...sync, hash: "" } }), { kind: "error" }],
    ["failure with a hash", parse({ ...failed, data: { hash: "h" } }), { kind: "failed", txHash: "h" }],
    ["failure with null data", parse({ ...failed, data: null }), { kind: "error" }],
    // sendGuardedTransaction returns this when the user declines approval
    ["user rejection", { code: ERROR_VALUE.TRANSACTION_REJECTED.status, data: null }, { kind: "rejected" }],
    ["possibly sent", { code: ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.status, data: { hash: "" } }, { kind: "unknown" }],
    [
      "possibly sent with a record",
      { code: ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.status, data: null, pendingBroadcastId: "r" },
      { kind: "unknown", pendingBroadcastId: "r" },
    ],
    ["null response", null, { kind: "error" }],
    ["undefined response", undefined, { kind: "error" }],
  ])("%s", (_name, response, expected) => {
    expect(toTxOutcome(response)).toEqual(expected);
  });

  it("maps a guard error to error", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await sendGuardedTransaction(null, { messages: [], gasFee: 1 });
    expect(toTxOutcome(response)).toEqual({ kind: "error" });
  });
});
