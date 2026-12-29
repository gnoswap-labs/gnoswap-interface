import { makeMsgCallMessage, makeMsgRunMessage, makeMsgSendMessage } from "@adena-wallet/sdk";

import { CreateTransactionDocumentParameters } from "./request";
import { TransactionService } from "./transaction-service";
import { WalletClient } from "@common/clients/wallet-client";
import { Document } from "src/types/transaction-messages.types";
import { CommonError } from "@common/errors";

import { GasToken } from "@common/values/token-constant";
import { mappedDocumentMessagesWithCaller } from "@utils/messages.utils";
import { isContractMessage, isRunMessage } from "@common/clients/wallet-client/protocols";

export class TransactionServiceImpl implements TransactionService {
  private walletClient: WalletClient | null;

  constructor(walletClient: WalletClient | null) {
    this.walletClient = walletClient;
  }

  public createDocument = async ({
    messages,
    // gasFee,
    // gasWanted,
    memo,
    account,
  }: CreateTransactionDocumentParameters): Promise<Document> => {
    if (!this.walletClient) {
      throw new CommonError("FAILED_INITIALIZE_WALLET");
    }

    const accountInfo = account ? null : await this.walletClient.getAccount();
    const accountNumber = account?.accountNumber ?? accountInfo?.data?.accountNumber ?? "0";
    const accountSequence = account?.sequence ?? accountInfo?.data?.sequence ?? "0";
    const caller = account?.address ?? accountInfo?.data?.address ?? "";

    const processedMsgs = messages.map(message => {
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

    return {
      msgs: mappedDocumentMessagesWithCaller(processedMsgs, caller),
      fee: {
        amount: [{ amount: "", denom: GasToken.denom as string }],
        gas: "",
      },
      chain_id: "",
      account_number: accountNumber,
      sequence: accountSequence,
      memo: memo || "",
    };
  };
}
