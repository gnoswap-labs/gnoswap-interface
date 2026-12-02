export interface AccountInfoResponse {
  status: string;
  address: string;
  coins: string;
  publicKey: {
    "@type": string;
    value: string;
  };
  accountNumber: string;
  sequence: string;
  chainId: string;
  email?: string;
}
