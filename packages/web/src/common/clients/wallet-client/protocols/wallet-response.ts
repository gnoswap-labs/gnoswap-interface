export interface WalletResponse<T = { hash?: string }> {
  code: number;
  status: string;
  type: string;
  message: string;
  data: T | null;
  /** Adena Mobile record of a transaction whose outcome is unknown, cleared once the user has seen the warning. */
  pendingBroadcastId?: string;
}
