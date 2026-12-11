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
