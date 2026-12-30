import { AdenaMobile, AdenaMobileError, AdenaMobileErrorCode, WalletErrorCode } from "@adena-wallet/sdk/mobile";
import { Secp256k1PubKeyType, Tx, TxSignature } from "@gnolang/tm2-js-client";

import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { ERROR_VALUE } from "@common/errors/adena";
import { createTimeout } from "@common/utils/client-util";
import { DEFAULT_CHAIN_FALLBACK_RPC_URL, DEFAULT_CHAIN_RPC_URL } from "@constants/environment.constant";
import { toIntegerString } from "@utils/integer-utils";
import { WalletType } from "src/types/wallet.types";

import {
  AccountInfo,
  isContractMessage,
  isRunMessage,
  SendTransactionRequestParam,
  SendTransactionResponse,
  SignArbitraryRequestParam,
  SignedArbitraryData,
  TransactionMessage,
  WalletResponse,
} from "../protocols";
import { AddNetworkResponse, SwitchNetworkResponse } from "../protocols/wallet-network";
import { WalletClient } from "../wallet-client";
import { getAdenaMobile } from "./adena-mobile";
import { addPendingBroadcast, removePendingBroadcast } from "./pending-broadcasts";

type AdenaErrorValue = (typeof ERROR_VALUE)[keyof typeof ERROR_VALUE];

/** The API refuses a proof signed more than five minutes after the time in its message. */
const SIGN_ARBITRARY_EXPIRY_MS = 4 * 60 * 1000;

const failure = ({ status: code, type }: AdenaErrorValue, message: string) => ({
  code,
  status: "failure",
  type,
  message,
  data: null,
});

const success = <T>(type: string, data: T): WalletResponse<T> => ({ code: 0, status: "success", type, message: "", data });

/** Maps an SDK error to the response the Adena extension gives for the same outcome. */
const toFailure = (error: unknown, rejected: AdenaErrorValue) => {
  if (!(error instanceof AdenaMobileError)) throw error;

  switch (error.code) {
    case WalletErrorCode.USER_REJECTED:
    case AdenaMobileErrorCode.CANCELED:
      return failure(rejected, error.message);
    case WalletErrorCode.TRANSACTION_FAILED:
      return failure(ERROR_VALUE.TRANSACTION_FAILED, error.message);
    case WalletErrorCode.PREVIOUS_TRANSACTION_PENDING:
      return failure(ERROR_VALUE.UNRESOLVED_TRANSACTION_EXISTS, error.message);
    case WalletErrorCode.ACCOUNT_MISMATCH:
      return failure(ERROR_VALUE.ACCOUNT_MISMATCH, error.message);
    case WalletErrorCode.NOT_CONNECTED:
      return failure(ERROR_VALUE.NOT_CONNECTED, error.message);
    default:
      return failure(ERROR_VALUE.UNEXPECTED_ERROR, error.message);
  }
};

/** The SDK documents that after these the transaction may still be on chain or be approved. */
export const OUTCOME_UNKNOWN_CODES: string[] = [
  WalletErrorCode.TRANSACTION_PENDING,
  AdenaMobileErrorCode.REQUEST_EXPIRED,
  AdenaMobileErrorCode.NOT_CONNECTED,
  AdenaMobileErrorCode.CANCELED,
];

const toMobileMessage = (message: TransactionMessage) => {
  if (isContractMessage(message)) {
    return {
      type: "/vm.m_call",
      value: { ...message, max_deposit: message.max_deposit ?? "", args: message.args?.map(arg => `${arg}`) ?? [] },
    };
  }
  if (isRunMessage(message)) {
    return { type: "/vm.m_run", value: { ...message, max_deposit: message.max_deposit ?? "" } };
  }
  return { type: "/bank.MsgSend", value: message };
};

let rpcProvider: Promise<GnoProvider> | null = null;

/** The wallet connects on the default chain only. */
const getRpcProvider = () => {
  rpcProvider ??= GnoProvider.create(DEFAULT_CHAIN_RPC_URL, {
    fallbackRpcUrl: DEFAULT_CHAIN_FALLBACK_RPC_URL,
  }).catch(error => {
    rpcProvider = null;
    throw error;
  });
  return rpcProvider;
};

/** Adena Mobile, reached over the Adena relay. Pairing happens before a client is created. */
export class AdenaMobileClient implements WalletClient {
  constructor(
    private readonly defaultMemo: string,
    private readonly mobile: AdenaMobile = getAdenaMobile(),
  ) {}

  private get account() {
    this.mobile.start();
    return this.mobile.getState().account;
  }

  public existsWallet = (): boolean => this.account !== null;

  public getWalletType(): WalletType {
    return "ADENA_MOBILE";
  }

  public async getAddress(): Promise<string | null> {
    return this.account?.address ?? null;
  }

  public async getNetworkChainId(): Promise<string | null> {
    return this.account?.chainId ?? null;
  }

  /** Read from the chain: the relay session carries only the address, the public key and the network. */
  public async getAccount(): Promise<WalletResponse<AccountInfo>> {
    const session = this.account;
    if (!session) return failure(ERROR_VALUE.NOT_CONNECTED, "Adena Mobile is not connected");

    const provider = await getRpcProvider();
    const account = await createTimeout(provider.getAccount(session.address)).catch((error: unknown) => {
      if (error instanceof Error && error.name === "AccountNotInitializedError") return null;
      throw error;
    });
    const identity = {
      address: session.address,
      chainId: session.chainId,
      publicKey: { "@type": session.publicKey ? Secp256k1PubKeyType : "", value: session.publicKey ?? "" },
    };

    // Not on chain until it first receives coins.
    if (!account) {
      return success("GET_ACCOUNT", {
        ...identity,
        status: "IN_ACTIVE" as const,
        coins: "0ugnot",
        accountNumber: "0",
        sequence: "0",
      });
    }

    const { coins, account_number: accountNumber, sequence } = account.BaseAccount;
    return success("GET_ACCOUNT", {
      ...identity,
      status: "ACTIVE" as const,
      coins,
      accountNumber: toIntegerString(accountNumber, "account number"),
      sequence: toIntegerString(sequence, "sequence"),
    });
  }

  public addEstablishedSite = async (): Promise<WalletResponse> =>
    this.account
      ? success("CONNECTION_SUCCESS", {})
      : failure(ERROR_VALUE.NOT_CONNECTED, "Adena Mobile is not connected");

  public async sign(): Promise<{ signed: Tx; signature: TxSignature[] }> {
    throw new Error("Sign method not implemented for Adena Mobile");
  }

  public signArbitrary = async (request: SignArbitraryRequestParam): Promise<WalletResponse<SignedArbitraryData>> => {
    try {
      const signed = await this.mobile.signArbitrary(request, { expiresInMs: SIGN_ARBITRARY_EXPIRY_MS });
      return success("SIGN_SUCCESS", signed);
    } catch (error) {
      return toFailure(error, ERROR_VALUE.SIGN_REJECTED);
    }
  };

  /** The fee is left to the wallet, which simulates the transaction as the extension does. */
  public sendTransaction = async <T = string[]>(
    transaction: SendTransactionRequestParam,
  ): Promise<WalletResponse<SendTransactionResponse<T | null>>> => {
    // Checked here so that NOT_CONNECTED from the SDK means the session ended while the request was out.
    if (!this.account) {
      return { ...failure(ERROR_VALUE.NOT_CONNECTED, "Adena Mobile is not connected"), data: null };
    }
    const pending = addPendingBroadcast();
    let keepRecord = false;
    try {
      const { hash, height } = await this.mobile.signAndBroadcast({
        messages: transaction.messages.map(toMobileMessage),
        memo: transaction.memo || this.defaultMemo,
      });
      return success("TRANSACTION_SUCCESS", { hash, height: height ?? "", data: null });
    } catch (error) {
      const sentHash = error instanceof AdenaMobileError ? error.data?.hash : undefined;
      const data = { hash: typeof sentHash === "string" ? sentHash : "", height: "", data: null };
      // Sent but not confirmed yet: submitted, and tracked by its hash. A failure would invite sending it again.
      if (error instanceof AdenaMobileError && error.code === WalletErrorCode.TRANSACTION_PENDING && data.hash) {
        return success("TRANSACTION_SUCCESS", data);
      }
      if (error instanceof AdenaMobileError && OUTCOME_UNKNOWN_CODES.includes(error.code)) {
        keepRecord = true;
        return {
          ...failure(ERROR_VALUE.TRANSACTION_OUTCOME_UNKNOWN, error.message),
          data,
          pendingBroadcastId: pending,
        };
      }
      return { ...toFailure(error, ERROR_VALUE.TRANSACTION_REJECTED), data };
    } finally {
      if (!keepRecord) removePendingBroadcast(pending);
    }
  };

  // The account and network of a session are fixed; useAdenaMobileSession follows its end.
  public addEventChangedAccount = () => {};

  public addEventChangedNetwork = () => {};

  public switchNetwork = async (): Promise<WalletResponse<SwitchNetworkResponse>> =>
    failure(ERROR_VALUE.UNSUPPORTED_TYPE, "Connect Adena Mobile again to change the network");

  public addNetwork = async (): Promise<WalletResponse<AddNetworkResponse>> =>
    failure(ERROR_VALUE.UNSUPPORTED_TYPE, "Adena Mobile does not take networks from a site");

  public async disconnect(): Promise<void> {
    await this.mobile.disconnect();
  }
}
