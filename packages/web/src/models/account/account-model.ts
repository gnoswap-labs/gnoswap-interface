export interface AccountModel {
  status: "ACTIVE" | "IN_ACTIVE" | "NONE";
  address: string;
  publicKeyType: string;
  publicKeyValue: string;
  accountNumber: string;
  sequence: string;
  chainId: string;
  email: string;
}
