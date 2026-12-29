import type { TxSignPayload } from "@gnolang/tm2-js-client";

import { WalletResponse } from "./wallet-response";

/** The wallet binds the page origin itself. */
export interface SignArbitraryRequestParam {
  /** Address expected to sign. */
  signer: string;
  /** Text signed as-is. */
  data: string;
  /** Use the proof is for. */
  purpose: string;
}

/** gno sign-data proof: the signed document and the signature over it. */
export interface SignedArbitraryData {
  signed: TxSignPayload;
  signature: {
    pubKey: {
      typeUrl: string;
      /** Base64 of the compressed Secp256k1 key, not protobuf-wrapped. */
      value: string;
    };
    /** Base64 of the 64-byte `r || s` signature. */
    signature: string;
  };
}

export interface WalletSignMethod {
  /**
   * Signs text off-chain as a gno sign-data proof, bound to the chain, the page origin and `purpose`,
   * to prove control of `signer`.
   */
  signArbitrary: (request: SignArbitraryRequestParam) => Promise<WalletResponse<SignedArbitraryData>>;
}
