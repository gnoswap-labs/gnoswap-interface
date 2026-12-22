export type WalletType = "ADENA" | "ADENA_MOBILE" | "SOCIAL_WALLET";
export type SocialLoginType = "email" | "google" | "twitter";

/** Whether transactions are reviewed in Adena itself, the extension or the mobile app, not in a modal of this app. */
export const isAdenaWalletType = (type: WalletType | null | undefined): boolean =>
  type === "ADENA" || type === "ADENA_MOBILE";

export interface WalletTypeState {
  type: WalletType | null;
  socialType: SocialLoginType | null;
}
export interface WalletConnectParams {
  walletType: WalletType;
  socialLoginType?: SocialLoginType;
}

export enum AdenaSdkConnectionState {
  DISCONNECTED,
  CONNECTING,
  CONNECTED,
  ERROR,
}
