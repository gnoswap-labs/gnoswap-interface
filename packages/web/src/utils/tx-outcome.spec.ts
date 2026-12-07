import { toTxOutcome } from "./tx-outcome";

it.each([
  [
    { code: 0, data: { hash: "tx" } },
    { kind: "success", txHash: "tx" },
  ],
  [
    { code: 4001, data: { hash: "tx" } },
    { kind: "failed", txHash: "tx" },
  ],
  [{ code: 4000 }, { kind: "rejected" }],
  [{ code: 5000 }, { kind: "error" }],
  [{ code: -1 }, { kind: "error" }],
  [null, { kind: "error" }],
  [{ code: 0 }, { kind: "success", txHash: undefined }],
  [
    { code: 4001, data: null },
    { kind: "failed", txHash: undefined },
  ],
] as const)("maps %j to %j", (response, expected) => {
  expect(toTxOutcome(response)).toStrictEqual(expected);
});
