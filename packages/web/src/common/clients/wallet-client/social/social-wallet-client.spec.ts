/** @jest-environment node */
import type { AdenaSDK } from "@adena-wallet/sdk";
import { MsgCall, MsgRun } from "@gnolang/gno-js-client";
import { Provider, Tx, uint8ArrayToBase64 } from "@gnolang/tm2-js-client";

import { Document } from "src/types/transaction-messages.types";

import { SocialWalletClient, documentToSDKTx } from "./social-wallet-client";

/** Shaped like a document from transformMessages: no max_deposit, and args may be null. */
const document: Document = {
  chain_id: "dev.gnoswap",
  account_number: "1",
  sequence: "2",
  fee: { amount: [{ denom: "ugnot", amount: "1" }], gas: "5000000" },
  msgs: [
    {
      type: "/vm.m_call",
      value: {
        caller: "g1caller",
        send: "",
        pkg_path: "gno.land/r/demo/foo",
        func: "Bar",
        args: null,
      } as unknown as MsgCall,
    },
    {
      type: "/vm.m_run",
      value: {
        caller: "g1caller",
        send: "",
        package: { name: "main", path: "", files: [{ name: "main.gno", body: "package main" }] },
      } as unknown as MsgRun,
    },
  ],
  memo: "",
};

describe("documentToSDKTx", () => {
  it("encodes messages built by the transaction guard", () => {
    expect(() => documentToSDKTx(document)).not.toThrow();
    expect(documentToSDKTx(document).messages).toHaveLength(2);
  });

  it("rejects gas and fee values that the numeric SDK builder cannot represent", () => {
    const unsafe = "9007199254740993";
    expect(() => documentToSDKTx({ ...document, fee: { ...document.fee, gas: unsafe } })).toThrow("safe integer");
    expect(() =>
      documentToSDKTx({ ...document, fee: { ...document.fee, amount: [{ denom: "ugnot", amount: unsafe }] } }),
    ).toThrow("safe integer");
    expect(() =>
      documentToSDKTx({ ...document, fee: { ...document.fee, gas: "9007199254740991" } }),
    ).not.toThrow();
  });

  it("does not substitute a different value for an explicit zero fee or gas", () => {
    const tx = documentToSDKTx({ ...document, fee: { amount: [{ denom: "ugnot", amount: "0" }], gas: "0" } });
    expect(tx.fee?.gas_wanted).toBe(0n);
    expect(tx.fee?.gas_fee).toBe("0ugnot");
  });
});

describe("SocialWalletClient", () => {
  it("gets account number and sequence from the unrounded account response", async () => {
    const client = new SocialWalletClient();
    const account = {
      address: "g1user",
      status: "ACTIVE",
      coins: "",
      chainId: "test",
      publicKey: { "@type": "/tm.PubKeySecp256k1", value: "key" },
      accountNumber: "9007199254740992",
      sequence: "9007199254740992",
    };
    Object.assign(client, {
      sdk: { getSocialUserProfile: jest.fn().mockResolvedValue({ email: "user@example.com" }) },
      provider: {
        getAccount: jest.fn().mockResolvedValue({ code: 0, status: "success", type: "GET_ACCOUNT", message: "", data: account }),
        getWallet: () => ({
          getProvider: () => ({
            getAccount: jest.fn().mockResolvedValue({
              BaseAccount: { account_number: "9007199254740993", sequence: "9007199254740995" },
            }),
          }),
        }),
      },
    });
    const result = await client.getAccount();
    expect(result.data?.accountNumber).toBe("9007199254740993");
    expect(result.data?.sequence).toBe("9007199254740995");
  });

  it("does not sign or broadcast a rounded SDK fee", async () => {
    const signTransaction = jest.fn();
    const broadcastTransaction = jest.fn();
    const client = new SocialWalletClient();
    Object.assign(client, { sdk: { signTransaction, broadcastTransaction } });
    const unsafe = "9007199254740993";
    await expect(
      client.sign({} as never, { ...document, fee: { ...document.fee, amount: [{ denom: "ugnot", amount: unsafe }] } }),
    ).rejects.toThrow("safe integer");
    await expect(client.sendTransaction({ messages: [], gasFee: unsafe })).rejects.toThrow("safe integer");
    expect(signTransaction).not.toHaveBeenCalled();
    expect(broadcastTransaction).not.toHaveBeenCalled();
  });
});

describe("SocialWalletClient.sign", () => {
  const provider = {} as Provider;

  const clientWith = (signTransaction: jest.Mock) => {
    const client = new SocialWalletClient();
    (client as unknown as { sdk: Pick<AdenaSDK, "signTransaction"> }).sdk = { signTransaction };
    return client;
  };

  it("returns the transaction the SDK signed", async () => {
    const signed = Tx.fromPartial({ memo: "signed", signatures: [{ signature: new Uint8Array([1, 2, 3]) }] });
    const signTransaction = jest.fn().mockResolvedValue({
      code: 0,
      status: "success",
      type: "SIGN_TX",
      message: "",
      data: { encodedTransaction: uint8ArrayToBase64(Tx.encode(signed).finish()) },
    });

    const result = await clientWith(signTransaction).sign(provider, document);

    expect(result.signed.memo).toBe("signed");
    expect(result.signed.signatures).toHaveLength(1);
  });

  it.each([
    ["a signing failure", { code: 4001, status: "failure", type: "SIGN_FAILED", message: "signing failed: boom" }],
    ["a disconnected wallet", { code: 1000, status: "failure", type: "NOT_CONNECTED", message: "" }],
    ["a success without a transaction", { code: 0, status: "success", type: "SIGN_TX", message: "" }],
  ])("throws on %s instead of returning an unsigned transaction", async (_, response) => {
    const signTransaction = jest.fn().mockResolvedValue({ ...response, data: null });

    await expect(clientWith(signTransaction).sign(provider, document)).rejects.toThrow(
      response.message || "Failed to sign the transaction",
    );
  });
});
