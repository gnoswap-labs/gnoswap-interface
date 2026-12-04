import { ERROR_VALUE } from "@common/errors/adena";

export type TxOutcome = "success" | "rejected" | "error";

export function getTxOutcome(code: number | undefined | null): TxOutcome {
  switch (code) {
    case 0:
      return "success";
    case ERROR_VALUE.TRANSACTION_REJECTED.status:
      return "rejected";
    case ERROR_VALUE.TRANSACTION_FAILED.status: // on-chain failure
      return "error";
    default: // guard failure (5000), unknown codes, or no response
      return "error";
  }
}

export function shouldTrackTx(code: number | undefined | null): boolean {
  return code === 0 || code === ERROR_VALUE.TRANSACTION_FAILED.status;
}
