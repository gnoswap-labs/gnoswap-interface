import { MsgAddPackage, MsgCall, MsgRun, MsgSend } from "@gnolang/gno-js-client";
import { Tx } from "@gnolang/tm2-js-client";

import { ContractMessage, Document } from "src/types/transaction-messages.types";

import type { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { WalletClient } from "@common/clients/wallet-client";

import {
  documentToDefaultTx,
  documentToTx,
  estimateSocialWalletFee,
  generateSendTransactionParams,
  makeGasInfoBy,
  sendGuardedTransaction,
  withGasFee,
} from "./transaction-utils";

const makeDocument = (msgs: ContractMessage[]): Document => ({
  chain_id: "dev.gnoswap",
  account_number: "1",
  sequence: "2",
  fee: {
    amount: [{ denom: "ugnot", amount: "1000" }],
    gas: "5000000",
  },
  msgs,
  memo: "",
});

/**
 * `documentToTx` rebuilds every message from scratch, so any field it forgets to
 * copy is silently dropped from the signed transaction. These decode the encoded
 * payload back to assert the VM deposit fields survive the round trip.
 */
describe("documentToTx", () => {
  it("preserves send and max_deposit on MsgCall", () => {
    const tx = documentToTx(
      makeDocument([
        {
          type: "/vm.m_call",
          value: {
            caller: "g1caller",
            send: "10ugnot",
            max_deposit: "123ugnot",
            pkg_path: "gno.land/r/demo/foo",
            func: "Bar",
            args: ["1"],
          } as MsgCall,
        },
      ]),
    );

    const decoded = MsgCall.decode(tx.messages[0].value);

    expect(tx.messages[0].type_url).toBe("/vm.m_call");
    expect(decoded.caller).toBe("g1caller");
    expect(decoded.send).toBe("10ugnot");
    expect(decoded.max_deposit).toBe("123ugnot");
    expect(decoded.args).toEqual(["1"]);
  });

  it("preserves send and max_deposit on MsgRun", () => {
    const tx = documentToTx(
      makeDocument([
        {
          type: "/vm.m_run",
          value: {
            caller: "g1caller",
            send: "10ugnot",
            max_deposit: "123ugnot",
            package: { name: "main", path: "", files: [{ name: "main.gno", body: "package main" }] },
          } as MsgRun,
        },
      ]),
    );

    const decoded = MsgRun.decode(tx.messages[0].value);

    expect(tx.messages[0].type_url).toBe("/vm.m_run");
    expect(decoded.send).toBe("10ugnot");
    expect(decoded.max_deposit).toBe("123ugnot");
    expect(decoded.package?.files[0].body).toBe("package main");
  });

  it("preserves send and max_deposit on MsgAddPackage", () => {
    const tx = documentToTx(
      makeDocument([
        {
          type: "/vm.m_addpkg",
          value: {
            creator: "g1creator",
            send: "10ugnot",
            max_deposit: "123ugnot",
            package: { name: "foo", path: "gno.land/r/demo/foo", files: [{ name: "foo.gno", body: "package foo" }] },
          } as MsgAddPackage,
        },
      ]),
    );

    const decoded = MsgAddPackage.decode(tx.messages[0].value);

    expect(tx.messages[0].type_url).toBe("/vm.m_addpkg");
    expect(decoded.creator).toBe("g1creator");
    expect(decoded.send).toBe("10ugnot");
    expect(decoded.max_deposit).toBe("123ugnot");
    expect(decoded.package?.path).toBe("gno.land/r/demo/foo");
  });

  it("encodes MsgSend and the bigint fee", () => {
    const tx = documentToTx(
      makeDocument([
        {
          type: "/bank.MsgSend",
          value: {
            from_address: "g1sender",
            to_address: "g1receiver",
            amount: "1000ugnot",
          } as MsgSend,
        },
      ]),
    );

    const decoded = MsgSend.decode(tx.messages[0].value);

    expect(decoded.from_address).toBe("g1sender");
    expect(decoded.amount).toBe("1000ugnot");
    expect(tx.fee?.gas_wanted).toBe(5000000n);
    expect(tx.fee?.gas_fee).toBe("1000ugnot");
  });
});

describe("documentToDefaultTx", () => {
  const document = makeDocument([
    {
      type: "/vm.m_call",
      value: {
        caller: "g1caller",
        send: "",
        max_deposit: "",
        pkg_path: "gno.land/r/demo/foo",
        func: "Bar",
        args: [],
      } as MsgCall,
    },
  ]);

  // An empty key encodes as an empty Any, which the node rejects as non-canonical.
  it("omits the signer key when the wallet reports none", () => {
    expect(documentToDefaultTx(document).signatures[0].pub_key).toBeUndefined();
    expect(documentToDefaultTx(document, { typeUrl: "", value: "" }).signatures[0].pub_key).toBeUndefined();
  });

  it("carries the signer key the wallet reports", () => {
    const value = Buffer.alloc(33, 2).toString("base64");

    const pubKey = documentToDefaultTx(document, { typeUrl: "/tm.PubKeySecp256k1", value }).signatures[0].pub_key;

    expect(pubKey?.type_url).toBe("/tm.PubKeySecp256k1");
    expect(pubKey?.value).toEqual(new Uint8Array([0x0a, 33, ...Buffer.alloc(33, 2)]));
  });
});

describe("estimateSocialWalletFee", () => {
  const document = makeDocument([]);
  const signedTx = documentToTx(document);
  const walletClient = { sign: jest.fn().mockResolvedValue({ signed: signedTx, signature: [] }) };

  it("simulates a tx signed with a fee the mempool rejects", async () => {
    const provider = {
      estimateGas: jest.fn().mockResolvedValue(BigInt(1_000_000)),
      getGasPriceExact: jest.fn().mockResolvedValue("0.001"),
    };

    await estimateSocialWalletFee(walletClient, document, provider);

    expect(walletClient.sign.mock.calls[0][1].fee.amount).toEqual([{ denom: "ugnot", amount: "1" }]);
    expect(provider.estimateGas).toHaveBeenCalledWith(signedTx);
  });

  it("covers the buffered gasWanted at the chain gas price", async () => {
    const provider = {
      estimateGas: jest.fn().mockResolvedValue(BigInt(1_000_001)),
      getGasPriceExact: jest.fn().mockResolvedValue("0.001"),
    };

    const { gasWanted, gasFee } = await estimateSocialWalletFee(walletClient, document, provider);

    expect(gasWanted).toBe("1200002");
    expect(gasFee).toBe("1441");
  });

  it("falls back to the minimum gas price when the chain reports none", async () => {
    const provider = {
      estimateGas: jest.fn().mockResolvedValue(BigInt(1_000_000)),
      getGasPriceExact: jest.fn().mockResolvedValue("0"),
    };

    expect(await estimateSocialWalletFee(walletClient, document, provider)).toEqual({
      gasWanted: "1200000",
      gasFee: "1440",
    });
  });

  it("keeps gas and fee exact when the simulation exceeds the JS integer range", async () => {
    const provider = {
      estimateGas: jest.fn().mockResolvedValue(9007199254740993n),
      getGasPriceExact: jest.fn().mockResolvedValue("0.001"),
    };
    expect(await estimateSocialWalletFee(walletClient, document, provider)).toEqual({
      gasWanted: "10808639105689192",
      gasFee: "12970366926828",
    });
  });
});

describe("exact transaction fee boundaries", () => {
  it("retains raw gas and fee through a transaction document", () => {
    const document = withGasFee(makeDocument([]), "9007199254740993", "9007199254740995");
    const tx = documentToTx(document);
    expect(tx.fee?.gas_wanted).toBe(9007199254740993n);
    expect(tx.fee?.gas_fee).toBe("9007199254740995ugnot");
  });

  it("lets the protobuf encoder reject gas beyond its signed 64-bit limit", () => {
    const tx = documentToTx(withGasFee(makeDocument([]), "9223372036854775808", "1"));
    expect(() => Tx.encode(tx).finish()).toThrow("too large");
  });

  it("converts decimal fee inputs to raw strings without rounding through a number", () => {
    expect(generateSendTransactionParams({
      messages: [],
      gasFee: "9007199254.740993",
      gasWanted: "9007199254740995",
    })).toEqual({ messages: [], gasFee: "9007199254740993", gasWanted: "9007199254740995" });
  });

  it("refuses numeric values already outside the exact range", () => {
    expect(() => generateSendTransactionParams({ messages: [], gasFee: 9007199254.740993 })).toThrow();
    expect(() => withGasFee(makeDocument([]), Number.MAX_SAFE_INTEGER + 1, 1)).toThrow();
  });
});

describe("sendGuardedTransaction", () => {
  const messages = [{ from_address: "sender", to_address: "recipient", amount: "10ugnot" }];
  const params = { messages, gasFee: "1", gasWanted: "500", memo: "submitted" };
  const response = { code: 0, data: { hash: "abc" } };

  it("establishes the Adena site before sending the generated parameters and options", async () => {
    const addEstablishedSite = jest.fn();
    const sendTransaction = jest.fn().mockImplementation(async () => {
      expect(addEstablishedSite).toHaveBeenCalledWith("Gnoswap");
      return response;
    });
    const wallet = { getWalletType: () => "ADENA", addEstablishedSite, sendTransaction } as unknown as WalletClient;
    const options = { withNotification: true, isVisibleResult: false };

    expect(await sendGuardedTransaction(wallet, { ...params, ...options })).toBe(response);
    expect(sendTransaction.mock.calls).toEqual([[{ ...params, ...options, gasFee: "1000000" }]]);
  });

  it("returns the guard failure when the wallet is missing", async () => {
    await expect(sendGuardedTransaction(null, params)).resolves.toEqual({
      code: 5000,
      data: null,
      message: "Wallet client is not initialized",
      status: "failure",
      type: "TRANSACTION_ERROR",
    });
  });

  describe("social wallet", () => {
    let transactionUtils: typeof import("./transaction-utils");
    let eventBus: typeof import("./event-bus").eventBus;
    let providerClass: typeof GnoProvider;

    beforeEach(() => {
      jest.useFakeTimers();
      jest.isolateModules(() => {
        transactionUtils = jest.requireActual("./transaction-utils");
        eventBus = jest.requireActual("./event-bus").eventBus;
        providerClass = jest.requireActual("@common/clients/gno-provider/gno-provider").GnoProvider;
      });
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it("fails without showing the approval modal when the fee cannot be estimated", async () => {
      jest.spyOn(providerClass, "create").mockRejectedValue(new Error("rpc down"));
      const emit = jest.spyOn(eventBus, "emit");
      const sendTransaction = jest.fn();
      const walletClient = {
        sendTransaction,
        getWalletType: () => "SOCIAL_WALLET",
        getAccount: jest.fn().mockResolvedValue({ data: { accountNumber: "1", sequence: "2" } }),
      } as unknown as WalletClient;

      const result = await transactionUtils.sendGuardedTransaction(walletClient, params);

      expect(result.status).toBe("failure");
      expect(emit).not.toHaveBeenCalled();
      expect(sendTransaction).not.toHaveBeenCalled();
    });

    it("sends the estimated fee and approved memo for a social wallet", async () => {
      const { TX_EVENTS, sendGuardedTransaction } = transactionUtils;
      const provider = { estimateGas: async () => 100n, getGasPriceExact: async () => "1" };
      jest.spyOn(providerClass, "create").mockResolvedValue(provider as unknown as GnoProvider);
      const sendTransaction = jest.fn().mockResolvedValue(response);
      const wallet = {
        getWalletType: () => "SOCIAL_WALLET",
        getAccount: async () => ({ data: {} }),
        sign: async () => ({ signed: {} }),
        sendTransaction,
      } as unknown as WalletClient;
      const approve = (document: Document) => eventBus.emit(TX_EVENTS.APPROVED, { ...document, memo: "approved" });
      eventBus.on(TX_EVENTS.SHOW_MODAL, approve);

      expect(await sendGuardedTransaction(wallet, params)).toBe(response);
      expect(sendTransaction.mock.calls).toEqual([[{ messages, gasWanted: "120", gasFee: "144", memo: "approved" }]]);
    });

    it("does not request approval when the SDK cannot represent the estimated fee", async () => {
      const provider = {
        estimateGas: jest.fn().mockResolvedValue(9007199254740993n),
        getGasPriceExact: jest.fn().mockResolvedValue("0.001"),
      } as unknown as GnoProvider;
      jest.spyOn(providerClass, "create").mockResolvedValue(provider);
      const emit = jest.spyOn(eventBus, "emit");
      const sendTransaction = jest.fn();
      const walletClient = {
        getWalletType: () => "SOCIAL_WALLET",
        getAccount: jest.fn().mockResolvedValue({ data: { accountNumber: "1", sequence: "2" } }),
        sign: jest.fn().mockResolvedValue({ signed: documentToTx(makeDocument([])), signature: [] }),
        sendTransaction,
      } as unknown as WalletClient;

      const result = await transactionUtils.sendGuardedTransaction(walletClient, params);
      expect(result.status).toBe("failure");
      expect(result.message).toContain("safe integer");
      expect(emit).not.toHaveBeenCalled();
      expect(sendTransaction).not.toHaveBeenCalled();
    });
  });
});

describe("makeGasInfoBy", () => {
  it("uses the exact gas price when calculating a fee", () => {
    expect(makeGasInfoBy("10000000000000000000000", "0.0010000000000000000001").gasFee).toBe(
      "10000000000000000001",
    );
  });

  it("uses the minimum gas price when the exact price is zero", () => {
    expect(makeGasInfoBy("1000000", "0").gasFee).toBe("1000");
  });
});
