import { WalletClient } from "@common/clients/wallet-client";
import BigNumber from "bignumber.js";
import { eventBus } from "./event-bus";

import {
  isContractMessage,
  isRunMessage,
  SendTransactionRequestParam,
  SendTransactionResponse,
  TransactionMessage,
  WalletResponse,
} from "@common/clients/wallet-client/protocols";
import { DEFAULT_GAS_WANTED, GAS_WANTED_BUFFER_SAFE_MARGIN } from "@common/values";
import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import {
  DEFAULT_CHAIN_FALLBACK_RPC_URL,
  DEFAULT_CHAIN_ID,
  DEFAULT_CHAIN_RPC_URL,
  WRAPPED_GNOT_PATH,
} from "@constants/environment.constant";
import { ContractMessage, Document } from "src/types/transaction-messages.types";

import { GasToken } from "@common/values/token-constant";
import { Any, MsgAddPackage, MsgCall, MsgEndpoint, MsgRun, MsgSend } from "@gnolang/gno-js-client";
import { Tx, TxFee } from "@gnolang/tm2-js-client";
import { TransactionService } from "@services/transaction";
import { createDocument } from "./messages.utils";
import { isNativeTokenPath, makeRawTokenAmount } from "./token-utils";
import { toIntegerString, toSafeInteger } from "./integer-utils";

export const TX_EVENTS = {
  SHOW_MODAL: "show-approve-modal",
  APPROVED: "transaction-approved",
  REJECTED: "transaction-rejected",
} as const;

export type TransactionEvent = (typeof TX_EVENTS)[keyof typeof TX_EVENTS];

export interface TransactionApprovalModalHandlers {
  handleApprove: (document: Document) => void;
  handleReject: () => void;
  cleanup: () => void;
}

const TIMEOUT_MS = 1 * 60 * 1000; // 1 minute
const DEFAULT_GAS_FEE = 1_000_000;
const MINIMUM_GAS_PRICE = 0.001 as const;
/**
 * Fixed 20% covers gradual rises. Read again the price at approval
 * if congestion outpaces it.
 */
const GAS_PRICE_BUFFER_MULTIPLIER = 1.2 as const;

export interface RawMemPackage {
  name: string;
  path: string;
  files: {
    name: string;
    body: string;
  }[];
}

/**
 * Creates event handlers for the Transaction Approval Modal
 */
const createTransactionApprovalModalHandlers = (
  resolve: (value: Document | false) => void,
): TransactionApprovalModalHandlers => {
  const cleanup = () => {
    eventBus.off(TX_EVENTS.APPROVED as TransactionEvent, handleApprove);
    eventBus.off(TX_EVENTS.REJECTED as TransactionEvent, handleReject);
  };

  const handleApprove = (updateDocument: Document) => {
    cleanup();
    resolve(updateDocument);
  };

  const handleReject = () => {
    cleanup();
    resolve(false);
  };

  return { handleApprove, handleReject, cleanup };
};

/**
 *
 * When linked to a social wallet
 * Brings up the transaction authorization modal and returns whether the user has authorized or not.
 *
 * Utility function to handle social wallet transaction approvals
 *
 * This function shows an approval modal for social wallet transactions
 * and returns a promise that resolves with the user's decision
 *
 * @returns Whether the user is approved - Promise<boolean>
 *
 */
export const showTransactionApprovalModal = async (document: Document): Promise<Document | false> => {
  return new Promise((resolve, reject) => {
    try {
      const { handleApprove, handleReject, cleanup } = createTransactionApprovalModalHandlers(resolve);

      eventBus.on(TX_EVENTS.APPROVED as TransactionEvent, handleApprove);
      eventBus.on(TX_EVENTS.REJECTED as TransactionEvent, handleReject);
      eventBus.emit(TX_EVENTS.SHOW_MODAL as TransactionEvent, document);

      setTimeout(() => {
        cleanup();
        reject(new Error("Transaction approval timeout"));
      }, TIMEOUT_MS);
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Transforms transaction messages to the required format
 */
const transformMessages = (messages: TransactionMessage[]): ContractMessage[] => {
  return messages.map(message => {
    if (isContractMessage(message)) {
      return {
        type: "/vm.m_call" as const,
        value: {
          caller: message.caller,
          send: message.send,
          max_deposit: message.max_deposit,
          pkg_path: message.pkg_path,
          func: message.func,
          args: message.args,
        } as MsgCall,
      };
    } else if (isRunMessage(message)) {
      return {
        type: "/vm.m_run" as const,
        value: {
          caller: message.caller,
          send: message.send,
          max_deposit: message.max_deposit,
          package: message.package,
        } as MsgRun,
      };
    } else {
      return {
        type: "/bank.MsgSend" as const,
        value: {
          from_address: message.from_address,
          to_address: message.to_address,
          amount: message.amount,
        } as MsgSend,
      };
    }
  });
};

/**
 *
 * Generate documents based on transaction data
 *
 * @param The WalletClient instance - walletClient
 * @param The transaction request parameters - transaction
 * @returns Generated transaction document
 *
 */
const generateTransactionDataDocument = async (
  walletClient: WalletClient,
  transaction?: SendTransactionRequestParam,
): Promise<Document> => {
  const account = await walletClient.getAccount();
  const { accountNumber = "0", sequence = "0" } = account.data || {};

  return createDocument({
    accountNumber,
    accountSequence: sequence,
    chainId: DEFAULT_CHAIN_ID || "",
    messages: transaction?.messages ? transformMessages(transaction.messages) : [],
    gasWanted: transaction?.gasWanted || DEFAULT_GAS_WANTED,
    gasFee: transaction?.gasFee || DEFAULT_GAS_FEE,
    memo: transaction?.memo || "",
  });
};

let socialRpcProvider: Promise<GnoProvider> | null = null;

/**
 * Provider for the default chain, the only chain the social wallet uses (see social/config.ts).
 *
 * Kept apart from the app provider, which follows the network the user selects.
 */
const getSocialRpcProvider = () => {
  socialRpcProvider ??= GnoProvider.create(DEFAULT_CHAIN_RPC_URL, {
    fallbackRpcUrl: DEFAULT_CHAIN_FALLBACK_RPC_URL,
  }).catch(error => {
    socialRpcProvider = null;
    throw error;
  });
  return socialRpcProvider;
};

/**
 * Estimates gasWanted and gasFee for a social wallet tx at the chain's current gas price.
 *
 * The simulated tx is signed because the node verifies signatures on simulate for MsgRun
 * and MsgAddPackage, and needs the pubkey of an account that has never sent a tx.
 * Its 1ugnot fee does not affect simulation but keeps any mempool from accepting it.
 *
 * The gas price is buffered too, since the block gas price can rise while the user
 * reviews the approval modal.
 */
export const estimateSocialWalletFee = async (
  walletClient: Pick<WalletClient, "sign">,
  document: Document,
  provider: Pick<GnoProvider, "estimateGas" | "getGasPriceExact"> | null = null,
): Promise<{ gasWanted: string; gasFee: string }> => {
  const rpcProvider = provider ?? (await getSocialRpcProvider());
  const { signed } = await walletClient.sign(
    rpcProvider as GnoProvider,
    withGasFee(document, document.fee.gas || DEFAULT_GAS_WANTED, "1"),
  );
  const [gasUsed, gasPrice] = await Promise.all([rpcProvider.estimateGas(signed), rpcProvider.getGasPriceExact()]);

  const gasWanted = BigNumber(gasUsed.toString())
    .multipliedBy(GAS_WANTED_BUFFER_SAFE_MARGIN)
    .integerValue(BigNumber.ROUND_CEIL)
    .toFixed(0);
  const gasFee = BigNumber(gasWanted)
    .multipliedBy(gasPrice === "0" ? MINIMUM_GAS_PRICE : gasPrice)
    .multipliedBy(GAS_PRICE_BUFFER_MULTIPLIER)
    .integerValue(BigNumber.ROUND_CEIL)
    .toFixed(0);

  return { gasWanted, gasFee };
};

type SendTransactionParams = Omit<SendTransactionRequestParam, "gasFee" | "gasWanted"> & {
  gasFee: string | number;
  gasWanted?: string | number;
};

/**
 * Sends the transaction after social wallet approval or Adena site registration.
 */
export const sendGuardedTransaction = async (
  walletClient: WalletClient | null,
  params: SendTransactionParams,
): Promise<WalletResponse<SendTransactionResponse<string[] | null>>> => {
  try {
    const transaction = generateSendTransactionParams(params);
    if (!walletClient) {
      throw new Error("Wallet client is not initialized");
    }

    if (walletClient.getWalletType() === "SOCIAL_WALLET") {
      const document = await generateTransactionDataDocument(walletClient, transaction);

      // The social wallet broadcasts the fee as given, unlike the Adena extension.
      // Without an estimate the tx would be rejected, so the error surfaces before the modal.
      const fee = await estimateSocialWalletFee(walletClient, document);
      // The social SDK's transaction builder takes numbers for both fields.
      toSafeInteger(fee.gasWanted, "gas wanted");
      toSafeInteger(fee.gasFee, "gas fee");

      const approvedDocument = await showTransactionApprovalModal(withGasFee(document, fee.gasWanted, fee.gasFee));

      if (!approvedDocument) {
        return {
          code: 4000,
          data: null,
          message: "The transaction has been rejected by the user.",
          status: "failure",
          type: "TRANSACTION_REJECTED",
        };
      }

      return await walletClient.sendTransaction({ ...transaction, ...fee, memo: approvedDocument.memo });
    }

    // Handle locked wallet state for Adena v1.15.0+ auto-lock compatibility
    const SITE_NAME = "Gnoswap";
    await walletClient.addEstablishedSite(SITE_NAME);
    return await walletClient.sendTransaction(transaction);
  } catch (error) {
    console.error("Transaction guard error:", error);
    return {
      code: 5000,
      data: null,
      message: error instanceof Error ? error.message : "Unknown transaction error occurred",
      status: "failure",
      type: "TRANSACTION_ERROR",
    };
  }
};

/**
 * Converts gasFee to raw ugnot, defaults gasWanted, drops an empty memo, and passes other fields through.
 */
export const generateSendTransactionParams = (params: SendTransactionParams): SendTransactionRequestParam => {
  const { gasFee, gasWanted = DEFAULT_GAS_WANTED, memo, ...rest } = params;
  const gasFeeRaw = makeRawTokenAmount(GasToken, gasFee);
  if (
    gasFeeRaw === null ||
    BigNumber(gasFeeRaw).isNegative() ||
    (typeof gasFee === "number" && (!Number.isFinite(gasFee) || BigNumber(gasFeeRaw).gt(Number.MAX_SAFE_INTEGER)))
  ) {
    throw new RangeError("gas fee cannot be represented exactly");
  }

  return {
    ...rest,
    gasFee: toIntegerString(gasFeeRaw, "gas fee"),
    gasWanted: toIntegerString(gasWanted, "gas wanted"),
    ...(memo && { memo }),
  };
};

/**
 * Checks if the given token path corresponds to the wrapped GNOT token path
 *
 * @param path - The token path to check
 * @returns True if the path matches wrapped GNOT path, false otherwise
 */
export const isWrappedGnotPath = (path: string) => path === WRAPPED_GNOT_PATH;

/**
 * Determines the appropriate send amount when trading with wrapped GNOT

 * @param {string} tokenAWrappedPath - The wrapped path of token A
 * @param {string} tokenBWrappedPath - The wrapped path of token B
 * @param {string} tokenAAmountRaw - The raw amount of token A
 * @param {string} tokenBAmountRaw - The raw amount of token B
 * @returns {string|null} The raw token amount to send if one of the tokens is wrapped GNOT, null otherwise
 */
export const getSendAmount = (
  tokenAWrappedPath: string,
  tokenBWrappedPath: string,
  tokenAAmountRaw: string,
  tokenBAmountRaw: string,
) => {
  if (isWrappedGnotPath(tokenAWrappedPath)) return tokenAAmountRaw;
  if (isWrappedGnotPath(tokenBWrappedPath)) return tokenBAmountRaw;
  return null;
};

export const getWrappedGNOTDepositAmount = (
  tokenAPath: string,
  tokenBPath: string,
  tokenAAmount: string,
  tokenBAmount: string,
): string => {
  if (isNativeTokenPath(tokenAPath)) return tokenAAmount;
  if (isNativeTokenPath(tokenBPath)) return tokenBAmount;
  return "0";
};

export function makeGasInfoBy(
  gasUsed: string | number | null | undefined,
  gasPrice: string | number | null | undefined,
): { gasWanted: string; gasFee: string } {
  const price = !gasPrice || BigNumber(gasPrice).isZero() ? MINIMUM_GAS_PRICE : gasPrice;
  const gasFeeBN = BigNumber(toIntegerString(gasUsed || 1000, "gas used")).multipliedBy(price);

  return {
    gasWanted: toIntegerString(DEFAULT_GAS_WANTED, "gas wanted"),
    gasFee: gasFeeBN.toFixed(0, BigNumber.ROUND_UP),
  };
}

export async function makeEstimateGasTransaction(
  document: Document | null | undefined,
  transactionService: TransactionService | null,
  gasUsed: string | number,
  gasPrice: string | number | null,
): Promise<Tx | null> {
  if (!document) return null;

  const { gasFee, gasWanted } = makeGasInfoBy(gasUsed, gasPrice);
  if (!transactionService || !gasFee || !gasWanted) return null;

  const modifedDocument = withGasFee(document, gasWanted, gasFee);

  const { signed } = await transactionService.createTransaction(modifedDocument).catch(() => {
    return { signed: null };
  });
  if (!signed) {
    return documentToDefaultTx(modifedDocument);
  }

  return signed;
}

export function withGasFee(document: Document, gasWanted: string | number, gasFee: string | number): Document {
  return {
    ...document,
    fee: {
      ...document.fee,
      gas: toIntegerString(gasWanted, "gas wanted"),
      amount: [
        {
          denom: GasToken.denom,
          amount: toIntegerString(gasFee, "gas fee"),
        },
      ],
    },
  };
}

export function documentToTx(document: Document): Tx {
  const messages: Any[] = document.msgs.map(encodeMessageValue);
  return {
    messages,
    fee: TxFee.create({
      gas_wanted: BigInt(document.fee.gas || "0"),
      gas_fee: document.fee.amount.map(feeAmount => `${feeAmount.amount}${feeAmount.denom}`).join(","),
    }),
    signatures: [],
    memo: document.memo,
  };
}

/** A signer's key as a wallet reports it: an amino type URL and base64 bytes. */
export interface SignerPublicKey {
  typeUrl: string;
  value: string;
}

/**
 * The signer key an unsigned simulation carries.
 *
 * Simulation skips signature verification, but the ante handler still has to
 * resolve a key for the signer, and it falls back to the one stored on the
 * account. An account that has never signed has none, so leaving this empty
 * fails such an account with `PubKey not found` before the verification bypass
 * is ever reached.
 *
 * A key type is a byte array in amino, which encodes as one length-delimited
 * field rather than the bare bytes. Without a key the field is omitted, since an empty one is non-canonical.
 */
function encodeSignerPublicKey(publicKey?: SignerPublicKey): Any | undefined {
  if (!publicKey?.typeUrl || !publicKey.value) return undefined;

  const raw = Buffer.from(publicKey.value, "base64");
  if (raw.length === 0 || raw.length > 0x7f) return undefined;

  return { type_url: publicKey.typeUrl, value: new Uint8Array([0x0a, raw.length, ...raw]) };
}

export function documentToDefaultTx(document: Document, publicKey?: SignerPublicKey): Tx {
  const messages: Any[] = document.msgs.map(encodeMessageValue);
  return {
    messages,
    fee: TxFee.create({
      gas_wanted: BigInt(document.fee.gas || "0"),
      gas_fee: document.fee.amount.map(feeAmount => `${feeAmount.amount}${feeAmount.denom}`).join(","),
    }),
    signatures: [
      {
        pub_key: encodeSignerPublicKey(publicKey),
        signature: new Uint8Array(),
        session_addr: "",
      },
    ],
    memo: document.memo,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function encodeMessageValue(message: { type: string; value: any }) {
  switch (message.type) {
    case MsgEndpoint.MSG_ADD_PKG: {
      const value = message.value as MsgAddPackage;
      const packageData = value.package
        ? {
            name: value.package.name,
            path: value.package.path,
            files: value.package.files.map(file => ({
              name: file.name,
              body: file.body,
            })),
          }
        : undefined;

      const msgAddPackage = MsgAddPackage.create({
        creator: value.creator,
        package: packageData,
        send: value.send || "",
        max_deposit: value.max_deposit || "",
      });

      return Any.create({
        type_url: MsgEndpoint.MSG_ADD_PKG,
        value: MsgAddPackage.encode(msgAddPackage).finish(),
      });
    }
    case MsgEndpoint.MSG_CALL: {
      const args: string[] = message.value.args ? (message.value.args.length === 0 ? null : message.value.args) : null;
      const result = MsgCall.create({
        args: args,
        caller: message.value.caller,
        func: message.value.func,
        pkg_path: message.value.pkg_path,
        send: message.value.send || "",
        max_deposit: message.value.max_deposit || "",
      });
      return Any.create({
        type_url: MsgEndpoint.MSG_CALL,
        value: MsgCall.encode(result).finish(),
      });
    }
    case MsgEndpoint.MSG_SEND: {
      return Any.create({
        type_url: MsgEndpoint.MSG_SEND,
        value: MsgSend.encode(MsgSend.create(message.value)).finish(),
      });
    }
    case MsgEndpoint.MSG_RUN: {
      const value = message.value as MsgRun;
      const packageData = value.package
        ? {
            name: value.package.name,
            path: value.package.path,
            files: value.package.files.map(file => ({
              name: file.name,
              body: file.body,
            })),
          }
        : undefined;

      const msgRun = MsgRun.create({
        caller: value.caller,
        package: packageData,
        // A zero-amount coin string fails MsgRun.ValidateBasic; "no send" is empty.
        send: value.send || "",
        max_deposit: value.max_deposit || "",
      });
      return Any.create({
        type_url: MsgEndpoint.MSG_RUN,
        value: MsgRun.encode(msgRun).finish(),
      });
    }
    default: {
      return Any.create({
        type_url: MsgEndpoint.MSG_CALL,
        value: MsgCall.encode(MsgCall.fromJSON(message.value)).finish(),
      });
    }
  }
}
