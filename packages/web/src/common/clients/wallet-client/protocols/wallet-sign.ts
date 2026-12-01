import type { SignArbitraryOptions, SignedArbitraryData } from "@adena-wallet/sdk";

import { WalletResponse } from "./wallet-response";

/**
 * `{ signer, data, purpose }`: the address expected to sign, the text signed as-is, and the use the
 * proof is for. The wallet binds the page origin itself. `purpose` is spelled out until the SDK types carry it.
 */
export type SignArbitraryRequestParam = SignArbitraryOptions & { purpose: string };

/** gno sign-data proof: the signed document and the signature over it. */
export type { SignedArbitraryData };

export interface WalletSignMethod {
  /**
   * Signs text off-chain as a gno sign-data proof, bound to the chain, the page origin and `purpose`,
   * to prove control of `signer`.
   */
  signArbitrary: (request: SignArbitraryRequestParam) => Promise<WalletResponse<SignedArbitraryData>>;
}
