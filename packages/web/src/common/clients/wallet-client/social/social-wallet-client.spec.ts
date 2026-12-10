/** @jest-environment node */
import { MsgCall, MsgRun } from "@gnolang/gno-js-client";
import { Tx } from "@gnolang/tm2-js-client";

import { Document } from "src/types/transaction-messages.types";

import { documentToSDKTx, SocialWalletClient } from "./social-wallet-client";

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

  it("requires an actual signed transaction from the SDK", async () => {
    const client = new SocialWalletClient();
    Object.assign(client, { sdk: { signTransaction: jest.fn().mockResolvedValue({ data: null }) } });
    await expect(client.sign({} as never, document)).rejects.toThrow("did not return a signed transaction");
  });

  it("returns the exact SDK-signed transaction", async () => {
    const signed = Tx.create({ fee: { gas_wanted: 5000000n, gas_fee: "1ugnot" } });
    const encodedTransaction = Buffer.from(Tx.encode(signed).finish()).toString("base64");
    const client = new SocialWalletClient();
    Object.assign(client, { sdk: { signTransaction: jest.fn().mockResolvedValue({ data: { encodedTransaction } }) } });
    const result = await client.sign({} as never, document);
    expect(result.signed.fee?.gas_wanted).toBe(5000000n);
    expect(result.signed.fee?.gas_fee).toBe("1ugnot");
  });
});
