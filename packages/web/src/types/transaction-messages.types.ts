import { MsgAddPackage, MsgCall, MsgRun, MsgSend } from "@gnolang/gno-js-client";

/**
 * Enum-like type for all supported message types in the Gno blockchain.
 * These correspond to the protobuf message type URLs used in transaction encoding.
 *
 * @see {@link https://github.com/gnolang/gno/tree/master/tm2/pkg/sdk/bank} - Bank module messages
 * @see {@link https://github.com/gnolang/gno/tree/master/gnovm/pkg/gnolang} - VM module messages
 */
export type EMessageType = "/bank.MsgSend" | "/vm.m_call" | "/vm.m_addpkg" | "/vm.m_run";

/**
 * Union type of all possible message value types from the gno-js-client.
 * Each message type has a specific structure defined by the Gno blockchain protocol.
 *
 * - MsgSend: Native GNOT token transfers between addresses
 * - MsgCall: Smart contract function calls (including GRC20 transfers)
 * - MsgAddPackage: Package/realm deployment to the blockchain
 * - MsgRun: Execute arbitrary Gno code (used for testing/development)
 */
export type TMessage = MsgAddPackage | MsgCall | MsgSend | MsgRun;

/**
 * Represents a typed message that can be included in a transaction.
 * This interface provides type safety by linking message types with their corresponding value structures.
 *
 * @example
 * ```typescript
 * const transferMessage: ContractMessage = {
 *   type: "/bank.MsgSend",
 *   value: {
 *     from_address: "g1sender",
 *     to_address: "g1receiver",
 *     amount: "1000ugnot"
 *   } as MsgSend
 * };
 * ```
 */
export interface ContractMessage {
  type: EMessageType;
  value: TMessage;
}

/**
 * Represents a transaction document that follows the Cosmos SDK transaction format.
 * This is the structure required for signing and broadcasting transactions on the Gno blockchain.
 *
 * The Document structure is designed to be wallet-agnostic and can be used with:
 * - Adena wallet (native Gno wallet)
 * - Future wallet implementations
 *
 * @see {@link https://docs.cosmos.network/v0.46/core/transactions.html} - Cosmos SDK transaction format
 */
export interface Document {
  /** The chain identifier (e.g., "test3" for testnet, "portal-loop" for mainnet) */
  chain_id: string;
  /** The account number from the blockchain state */
  account_number: string;
  /** The sequence number (nonce) for replay protection */
  sequence: string;
  /** Fee configuration for the transaction */
  fee: {
    /** Array of fee amounts (typically single entry with ugnot) */
    amount: {
      /** Token denomination (usually "ugnot") */
      denom: string;
      /** Amount in smallest unit (1 GNOT = 1,000,000 ugnot) */
      amount: string;
    }[];
    /** Maximum gas units that can be consumed */
    gas: string;
    /** Optional account that pays fees on behalf of the transaction signer */
    granter?: string;
    /** Optional explicit fee payer (when different from signer) */
    payer?: string;
  };
  /** Array of typed messages to execute in the transaction */
  msgs: ContractMessage[];
  /** Optional memo field for additional transaction metadata */
  memo: string;
}
