export type WalletType = "ADENA" | "ADENA_MOBILE";

/** Whether transactions are reviewed in Adena itself, the extension or the mobile app, not in a modal of this app. */
export const isAdenaWalletType = (type: WalletType | null | undefined): boolean =>
  type === "ADENA" || type === "ADENA_MOBILE";

export interface WalletTypeState {
  type: WalletType | null;
}
