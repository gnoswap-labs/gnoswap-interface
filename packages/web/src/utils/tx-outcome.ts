import { ERROR_VALUE } from "@common/errors/adena";

export type TxOutcome =
  | { kind: "success"; txHash: string }
  | { kind: "failed"; txHash: string } // recorded on chain but failed
  | { kind: "rejected" }
  | { kind: "error" }; // guard failure (5000), unknown codes, no response, or a thrown error

/** An outcome recorded on chain, so it has a hash to track. */
type RecordedTxOutcome = Extract<TxOutcome, { kind: "success" | "failed" }>;

export function isRecorded(outcome: TxOutcome): outcome is RecordedTxOutcome {
  return outcome.kind === "success" || outcome.kind === "failed";
}

type TxResponse = { code: number; data?: { hash?: string } | null } | null | undefined;

export function toTxOutcome(response: TxResponse): TxOutcome {
  const txHash = response?.data?.hash;
  switch (response?.code) {
    case 0:
      return txHash ? { kind: "success", txHash } : { kind: "error" };
    case ERROR_VALUE.TRANSACTION_FAILED.status:
      return txHash ? { kind: "failed", txHash } : { kind: "error" };
    case ERROR_VALUE.TRANSACTION_REJECTED.status:
      return { kind: "rejected" };
    default:
      return { kind: "error" };
  }
}

/** Sends a transaction and maps the response. A throw, sync or async, becomes an `error` outcome and is logged with the label. */
export async function submitTx(label: string, send: () => Promise<TxResponse>): Promise<TxOutcome> {
  try {
    return toTxOutcome(await send());
  } catch (error) {
    console.error(`${label} Error:`, error);
    return { kind: "error" };
  }
}
