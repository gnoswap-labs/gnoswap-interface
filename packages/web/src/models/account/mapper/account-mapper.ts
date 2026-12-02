import { AccountInfoResponse } from "@repositories/account";
import { AccountModel } from "@models/account/account-model";
import { WalletResponse } from "@common/clients/wallet-client/protocols";

export class AccountMapper {
  public static fromResponse(response: WalletResponse<AccountInfoResponse>): AccountModel {
    if (response.data === null) {
      return {
        status: "NONE",
        publicKeyType: "",
        publicKeyValue: "",
        accountNumber: "0",
        sequence: "0",
        chainId: "",
        address: "",
        email: "",
      };
    }

    const { address, status, accountNumber, chainId, publicKey, sequence, email } = response.data;

    return {
      status: status === "ACTIVE" ? "ACTIVE" : "IN_ACTIVE",
      publicKeyType: publicKey ? publicKey["@type"] : "",
      publicKeyValue: publicKey ? publicKey.value : "",
      accountNumber,
      sequence,
      chainId,
      address,
      email: email || "",
    };
  }
}
