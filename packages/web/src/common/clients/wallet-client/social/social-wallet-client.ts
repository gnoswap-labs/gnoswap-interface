import {
  AdenaSDK,
  GnoSocialWalletProvider,
  TransactionMessage as SDKTransactionMessage,
  SocialEmailPasswordlessConfigure,
  SocialGoogleConfigure,
  SocialTwitterConfigure,
  WalletResponseExecuteType,
  WalletResponseFailureType,
  makeResponseMessage,
  makeAddPackageMessage,
  makeMsgCallMessage,
  makeMsgRunMessage,
  makeMsgSendMessage,
  TransactionBuilder,
} from "@adena-wallet/sdk";
import { MsgAddPackage, MsgCall, MsgRun, MsgSend } from "@gnolang/gno-js-client";
import {
  base64ToUint8Array,
  Provider,
  Secp256k1PubKeyType,
  Tx,
  TxSignature,
  uint8ArrayToBase64,
} from "@gnolang/tm2-js-client";

import { createTimeout } from "@common/utils/client-util";
import { DEFAULT_GAS_WANTED } from "@common/values";
import { DEFAULT_CHAIN_ID } from "@constants/environment.constant";
import { IS_SOCIAL_LOGIN_DISABLED } from "@constants/common.constant";
import { SocialLoginType, WalletType } from "src/types/wallet.types";
import { AdenaSendTransactionSuccessResponse } from "../adena/adena";
import { parseTransactionResponse } from "../adena/adena-client.util";
import {
  AccountInfo,
  AddNetworkRequestParam,
  AddNetworkResponse,
  DEFAULT_ACCOUNT_INFO,
  SendTransactionRequestParam,
  SendTransactionResponse,
  SignArbitraryRequestParam,
  SignedArbitraryData,
  SwitchNetworkResponse,
  WalletResponse,
  isContractMessage,
  isRunMessage,
} from "../protocols";
import { WalletClient } from "../wallet-client";
import { getSocialWalletConfig } from "./config";
import { GNOT_UNIT_DENOM } from "@common/values/token-constant";
import { AUTH_STORE_KEY } from "@hooks/common/use-auto-disconnect";
import { ContractMessage, Document } from "src/types/transaction-messages.types";
import { toIntegerString, toPositiveSafeInteger, toSafeInteger } from "@utils/integer-utils";

/**
 * Converts a document message into an SDK message.
 *
 * Fills send, max_deposit and args, which documents may leave unset and the SDK's
 * bundled encoders cannot handle.
 */
const toSDKMessage = (message: ContractMessage): SDKTransactionMessage => {
  switch (message.type) {
    case "/bank.MsgSend":
      return makeMsgSendMessage(message.value as MsgSend);
    case "/vm.m_addpkg": {
      const value = message.value as MsgAddPackage;
      return makeAddPackageMessage({ ...value, send: value.send ?? "", max_deposit: value.max_deposit ?? "" });
    }
    case "/vm.m_run": {
      const value = message.value as MsgRun;
      return makeMsgRunMessage({
        ...value,
        send: value.send ?? "",
        max_deposit: value.max_deposit ?? "",
        max_send: "",
      });
    }
    default: {
      const value = message.value as MsgCall;
      return makeMsgCallMessage({
        ...value,
        send: value.send ?? "",
        max_deposit: value.max_deposit ?? "",
        args: value.args ?? [],
      });
    }
  }
};

/**
 * Rebuilds a document with the SDK's transaction builder so its messages and
 * fee use the encoding expected by the SDK's signing path.
 */
export const documentToSDKTx = (document: Document) => {
  const [gasFee] = document.fee.amount;

  return TransactionBuilder.create()
    .messages(...document.msgs.map(toSDKMessage))
    .gasWanted(toSafeInteger(document.fee.gas || DEFAULT_GAS_WANTED, "gas wanted"))
    .fee(toPositiveSafeInteger(gasFee?.amount, "Transaction fee"), gasFee?.denom || GNOT_UNIT_DENOM)
    .memo(document.memo || "")
    .build();
};

export class SocialWalletClient implements WalletClient {
  private sdk: AdenaSDK | null;
  private provider: GnoSocialWalletProvider | null;
  private address: string | null;
  private _type: SocialLoginType | null;
  private _email: string | null;

  constructor() {
    this.sdk = null;
    this.provider = null;
    this.address = null;
    this._type = null;
    this._email = null;
  }

  public async disconnect() {
    try {
      await this.sdk?.disconnectWallet();

      this.sdk = null;
      this.provider = null;
      this.address = null;
      this._type = null;
      this._email = null;
      localStorage.removeItem(AUTH_STORE_KEY);
    } catch (error) {
      console.error("Failed to disconnect social wallet:", error);
      throw error;
    }
  }

  public async initSocialWallet(loginType: SocialLoginType, email?: string) {
    if (IS_SOCIAL_LOGIN_DISABLED) {
      throw new Error("Social login is disabled");
    }
    const config = getSocialWalletConfig(loginType, email);
    const provider = await this.createSocialWalletProvider(loginType, config);
    this.provider = provider;
    this.sdk = new AdenaSDK(provider);
    this._type = loginType;
    await this.sdk.connectWallet();
  }

  private getSocialWallet() {
    if (!this.provider || !this.sdk) {
      throw new Error("Social wallet not initialized");
    }
    return this.provider;
  }

  private createSocialWalletProvider(
    loginType: SocialLoginType,
    config: SocialGoogleConfigure | SocialTwitterConfigure | SocialEmailPasswordlessConfigure,
  ): Promise<GnoSocialWalletProvider> {
    switch (loginType) {
      case "email":
        return GnoSocialWalletProvider.createEmailPasswordless(config as SocialEmailPasswordlessConfigure);
      case "google":
        return GnoSocialWalletProvider.createGoogle(config as SocialGoogleConfigure);
      case "twitter":
        return GnoSocialWalletProvider.createTwitter(config as SocialTwitterConfigure);
    }
  }

  public existsWallet = (): boolean => {
    return this.provider !== null && this.sdk !== null;
  };

  public getWalletType(): WalletType {
    return "SOCIAL_WALLET";
  }

  public getLoginType(): SocialLoginType | null {
    return this._type;
  }

  public get type(): SocialLoginType | null {
    return this._type;
  }

  public async sign(provider: Provider, document: Document): Promise<{ signed: Tx; signature: TxSignature[] }> {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }

    const response = await this.sdk.signTransaction({ tx: documentToSDKTx(document) });

    // The SDK reports a signing failure as a response; an unsigned tx must not go on to the node.
    if (response.status !== "success" || !response.data?.encodedTransaction) {
      throw new Error(response.message || "Failed to sign the transaction");
    }

    const decodedTransaction = base64ToUint8Array(response.data.encodedTransaction);
    const signedTx = Tx.decode(decodedTransaction);

    return {
      signed: signedTx,
      signature: [],
    };
  }

  public async signArbitrary(request: SignArbitraryRequestParam): Promise<WalletResponse<SignedArbitraryData>> {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }

    const response = await this.sdk.signArbitrary(request);

    return {
      code: response.code,
      status: response.status,
      type: response.type,
      message: response.message,
      data: response.data ?? null,
    };
  }

  public async getAddress(): Promise<string | null> {
    if (!this.address) {
      return this.getAccount().then(account => account.data?.address || null);
    }
    return this.address;
  }

  public async getAccount(): Promise<WalletResponse<AccountInfo>> {
    const wallet = this.getSocialWallet().getWallet();
    if (!wallet) return makeResponseMessage(WalletResponseFailureType.NOT_CONNECTED);

    const address = await wallet.getAddress();
    const provider = wallet.getProvider();
    // Read a single account snapshot; the SDK convenience method converts the counters to numbers first.
    const account = await createTimeout(provider.getAccount(address)).catch((error: unknown) => {
      if (error instanceof Error && error.name === "AccountNotInitializedError") return null;
      throw error;
    });

    let email = "";
    if (this.sdk) {
      try {
        email = await this.getUserEmail();
        this._email = email;
      } catch (error) {
        console.log("Failed to get user email: ", error);
      }
    }

    if (!account) {
      return {
        status: "success",
        code: 0,
        type: WalletResponseExecuteType.GET_ACCOUNT,
        message: "Account not found",
        data: {
          ...DEFAULT_ACCOUNT_INFO,
          chainId: DEFAULT_CHAIN_ID || "",
          address,
          email,
        },
      };
    }

    const baseAccount = account.BaseAccount;
    const [chainId, signingKey] = await Promise.all([
      createTimeout(provider.getStatus()).then(response => response.node_info.network),
      wallet.getSigner().getPublicKey(),
    ]);
    const data: AccountInfo = {
      status: "ACTIVE",
      address,
      coins: baseAccount.coins,
      chainId,
      publicKey: { "@type": Secp256k1PubKeyType, value: uint8ArrayToBase64(signingKey) },
      accountNumber: toIntegerString(baseAccount.account_number, "account number"),
      sequence: toIntegerString(baseAccount.sequence, "sequence"),
      email,
    };
    this.address = address;
    return makeResponseMessage(WalletResponseExecuteType.GET_ACCOUNT, data);
  }

  public addEstablishedSite = async (sitename: string): Promise<WalletResponse> => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }
    const response = await createTimeout(this.sdk.addEstablish({ siteName: sitename }));
    return {
      status: response.status,
      code: response.code,
      type: response.type,
      message: response.message,
      data: response.data ? { hash: "" } : null,
    };
  };

  public sendTransaction = async <T = string[]>(
    transaction: SendTransactionRequestParam,
  ): Promise<WalletResponse<SendTransactionResponse<T | null>>> => {
    // Check if the SDK is initialized
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }

    // Convert messages from an incoming transaction to SDK format
    const messages: SDKTransactionMessage[] = transaction.messages.map(message => {
      if (isContractMessage(message)) {
        return makeMsgCallMessage({
          ...message,
          max_deposit: message.max_deposit ?? "",
          args: message.args?.map(arg => `${arg}`) || [],
        });
      }
      if (isRunMessage(message)) {
        return makeMsgRunMessage({
          ...message,
          max_deposit: message.max_deposit ?? "",
          max_send: "",
        });
      }
      return makeMsgSendMessage(message);
    });

    const tx = TransactionBuilder.create()
      .messages(...messages)
      .gasWanted(toSafeInteger(transaction.gasWanted ?? DEFAULT_GAS_WANTED, "gas wanted"))
      .fee(toPositiveSafeInteger(transaction.gasFee, "Transaction fee"), GNOT_UNIT_DENOM)
      .memo(transaction.memo || "")
      .build();

    // Broadcasting transactions to the network with broadcastTransaction
    return createTimeout<WalletResponse<SendTransactionResponse<T | null>>>(
      this.sdk.broadcastTransaction({ tx }).then(response => {
        return parseTransactionResponse(
          response as WalletResponse<AdenaSendTransactionSuccessResponse>,
        ) as WalletResponse<SendTransactionResponse<T | null>>;
      }),
    );
  };

  public addEventChangedAccount = (callback: (accountId: string) => void) => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }

    this.sdk.onChangeAccount({
      callback: (address: string) => {
        this.address = address;
        callback(address);
      },
    });
  };

  public addEventChangedNetwork = (callback: (networkId: string) => void) => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }

    this.sdk.onChangeAccount({
      callback: callback,
    });
  };

  public static async createSocialWalletClient(loginType: SocialLoginType, email?: string) {
    if (typeof window === "undefined" || IS_SOCIAL_LOGIN_DISABLED) {
      return null;
    }

    const client = new SocialWalletClient();

    try {
      await client.initSocialWallet(loginType, email);
      return client;
    } catch (error) {
      console.error("Failed to initialize Social wallet:", error);
      return null;
    }
  }

  public addNetwork = (network: AddNetworkRequestParam): Promise<WalletResponse<AddNetworkResponse>> => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }
    return createTimeout(
      this.sdk.addNetwork({
        chainId: network.chainId,
        chainName: network.chainName,
        rpcUrl: network.rpcUrl,
      }) as Promise<WalletResponse<AddNetworkResponse>>,
    );
  };

  public switchNetwork = (chainId: string): Promise<WalletResponse<SwitchNetworkResponse>> => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }
    return createTimeout(this.sdk.switchNetwork({ chainId })) as Promise<WalletResponse<SwitchNetworkResponse>>;
  };

  public getUserEmail = async () => {
    if (!this.sdk) {
      throw new Error("Social wallet not initialized");
    }
    const userInfo = await this.sdk.getSocialUserProfile();

    return userInfo?.email || userInfo?.name || "";
  };
}
