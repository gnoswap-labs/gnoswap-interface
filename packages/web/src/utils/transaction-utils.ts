import { WalletClient } from "@common/clients/wallet-client";
import BigNumber from "bignumber.js";

import {
  SendTransactionRequestParam,
  SendTransactionResponse,
  WalletResponse,
} from "@common/clients/wallet-client/protocols";
import { DEFAULT_GAS_WANTED } from "@common/values";
import { Document } from "src/types/transaction-messages.types";

import { GasToken } from "@common/values/token-constant";
import { Any, MsgAddPackage, MsgCall, MsgEndpoint, MsgRun, MsgSend } from "@gnolang/gno-js-client";
import { Tx, TxFee } from "@gnolang/tm2-js-client";
import { isNativeTokenPath, makeRawTokenAmount } from "./token-utils";
import { toIntegerString } from "./integer-utils";

type SendTransactionParams = Omit<SendTransactionRequestParam, "gasFee" | "gasWanted"> & {
  gasFee: string | number;
  gasWanted?: string | number;
};

/**
 * Sends the transaction after Adena site registration.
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
  if (gasFeeRaw === null || (typeof gasFee === "number" && BigNumber(gasFeeRaw).gt(Number.MAX_SAFE_INTEGER))) {
    throw new RangeError("gas fee cannot be represented exactly");
  }

  return {
    ...rest,
    gasFee: toIntegerString(gasFeeRaw, "gas fee"),
    gasWanted: toIntegerString(gasWanted, "gas wanted"),
    ...(memo && { memo }),
  };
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
