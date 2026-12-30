import { ERROR_VALUE } from "@common/errors/adena";

export type TxOutcome =
  | { kind: "success"; txHash: string }
  | { kind: "failed"; txHash: string } // recorded on chain but failed
  | { kind: "rejected" }
  | { kind: "unknown"; pendingBroadcastId?: string } // may be on chain: sending it again could repeat it
  | { kind: "error" }; // guard failure (5000), unknown codes, no response, or a thrown error

type TxResponse = { code: number; data?: { hash?: string } | null; pendingBroadcastId?: string } | null | undefined;

export const isTxOutcomeUnknown = (response: TxResponse) =>
  response?.code === ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.status;

export function toTxOutcome(response: TxResponse): TxOutcome {
  const txHash = response?.data?.hash;
  switch (response?.code) {
    case 0:
      return txHash ? { kind: "success", txHash } : { kind: "error" };
    case ERROR_VALUE.TRANSACTION_FAILED.status:
      return txHash ? { kind: "failed", txHash } : { kind: "error" };
    case ERROR_VALUE.TRANSACTION_REJECTED.status:
      return { kind: "rejected" };
    case ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN.status:
      return response.pendingBroadcastId
        ? { kind: "unknown", pendingBroadcastId: response.pendingBroadcastId }
        : { kind: "unknown" };
    default:
      return { kind: "error" };
  }
}
