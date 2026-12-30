import { AdenaMobile, AdenaMobileError } from "@adena-wallet/sdk/mobile";
import { extractAccountFromResponse } from "@gnolang/tm2-js-client";

import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { toTxOutcome } from "@utils/tx-outcome";

import { AdenaMobileClient } from "./adena-mobile-client";
import { readPendingBroadcasts } from "./pending-broadcasts";

const ACCOUNT = { address: "g1mobile", publicKey: "A09OKtmcNNYLm6YoPJQxqEGK+Gcy", chainId: "dev.gnoswap", expiresAt: 1 };

const setup = (account: typeof ACCOUNT | null = ACCOUNT) => {
  const mobile = {
    start: jest.fn(),
    getState: () => ({ account }),
    signAndBroadcast: jest.fn(),
    signArbitrary: jest.fn(),
    disconnect: jest.fn(),
  };
  return { mobile, client: new AdenaMobileClient("default memo", mobile as unknown as AdenaMobile) };
};

const MESSAGE = { caller: "g1mobile", send: "", pkg_path: "gno.land/r/demo", func: "Swap", args: [1, true, "x"] };
const REQUEST = { messages: [MESSAGE], gasFee: "1000000", gasWanted: "10000000" };

describe("AdenaMobileClient", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
  });

  it("asks the wallet to send, leaving it the fee, and reports the hash", async () => {
    const { client, mobile } = setup();
    mobile.signAndBroadcast.mockResolvedValue({ hash: "HASH", height: "42", committed: true });

    const response = await client.sendTransaction(REQUEST);

    expect(mobile.signAndBroadcast).toHaveBeenCalledWith({
      messages: [{ type: "/vm.m_call", value: { ...MESSAGE, max_deposit: "", args: ["1", "true", "x"] } }],
      memo: "default memo",
    });
    expect(response).toMatchObject({ code: 0, status: "success", data: { hash: "HASH", height: "42" } });
  });

  it.each([
    ["USER_REJECTED", undefined, "rejected", 4000],
    ["TRANSACTION_FAILED", { hash: "H" }, "failed", 4001],
    ["TRANSACTION_FAILED", undefined, "error", 4001],
    // Sent: tracked by its hash, not offered to send again.
    ["TRANSACTION_PENDING", { hash: "H" }, "success", 0],
    // May be on chain: the user is told to look before sending it again.
    ["TRANSACTION_PENDING", undefined, "unknown", 9001],
    ["REQUEST_EXPIRED", undefined, "unknown", 9001],
    ["NOT_CONNECTED", undefined, "unknown", 9001],
    ["CANCELED", undefined, "unknown", 9001],
    // Not sent.
    ["RELAY_ERROR", undefined, "error", 9000],
    ["PREVIOUS_TRANSACTION_PENDING", undefined, "error", 1001],
  ])("maps %s with %p to a %s outcome", async (code, data, kind, status) => {
    const { client, mobile } = setup();
    mobile.signAndBroadcast.mockRejectedValue(new AdenaMobileError(code, "message", data));

    const response = await client.sendTransaction(REQUEST);

    expect(response.code).toBe(status);
    expect(toTxOutcome(response).kind).toBe(kind);
    // A possibly sent transaction stays recorded until the user has seen its warning; a settled one is forgotten.
    expect(readPendingBroadcasts()).toEqual(kind === "unknown" ? [response.pendingBroadcastId] : []);
  });

  it("forgets its record when the wallet call throws", async () => {
    const { client, mobile } = setup();
    mobile.signAndBroadcast.mockRejectedValue(new Error("bug"));

    await expect(client.sendTransaction(REQUEST)).rejects.toThrow("bug");
    expect(readPendingBroadcasts()).toEqual([]);
  });

  it("signs messages over the relay before the API stops accepting them", async () => {
    const { client, mobile } = setup();
    const request = { signer: "g1mobile", data: "text", purpose: "leaderboard.setHidden" };
    const proof = { signed: {}, signature: {} };
    mobile.signArbitrary.mockResolvedValueOnce(proof).mockRejectedValueOnce(new AdenaMobileError("USER_REJECTED", "no"));

    expect(await client.signArbitrary(request)).toMatchObject({ code: 0, data: proof });
    expect(mobile.signArbitrary).toHaveBeenCalledWith(request, { expiresInMs: 240_000 });
    expect(await client.signArbitrary(request)).toMatchObject({ code: 4000, type: "SIGN_REJECTED", data: null });
  });

  it("reads the account from the chain", async () => {
    const getAccount = jest.fn().mockResolvedValueOnce({
      BaseAccount: { coins: "5ugnot", account_number: "7", sequence: "9007199254740993" },
    });
    jest.spyOn(GnoProvider, "create").mockResolvedValue({ getAccount } as unknown as GnoProvider);
    const { client } = setup();

    expect(await client.getAccount()).toMatchObject({
      code: 0,
      data: {
        status: "ACTIVE", address: "g1mobile", chainId: "dev.gnoswap", accountNumber: "7", sequence: "9007199254740993",
        publicKey: { "@type": "/tm.PubKeySecp256k1", value: ACCOUNT.publicKey },
      },
    });

    // The node answers "null" for an address that never received coins.
    getAccount.mockImplementationOnce(async () => extractAccountFromResponse(btoa("null")));
    expect(await client.getAccount()).toMatchObject({
      code: 0, data: { status: "IN_ACTIVE", address: "g1mobile", chainId: "dev.gnoswap" },
    });

    getAccount.mockImplementationOnce(async () => extractAccountFromResponse(btoa("{}")));
    await expect(client.getAccount()).rejects.toThrow("unable to decode account response");
  });

  it("reports a missing session instead of starting a pairing", async () => {
    const { client } = setup(null);

    expect(client.existsWallet()).toBe(false);
    expect(await client.addEstablishedSite()).toMatchObject({ code: 1000, type: "NOT_CONNECTED" });
    expect(await client.getAccount()).toMatchObject({ code: 1000, type: "NOT_CONNECTED" });
  });

  it.each([
    ["answered", (resolve: (value: unknown) => void) => resolve({ hash: "HASH" })],
    ["rejected", (_: unknown, reject: (error: unknown) => void) => reject(new AdenaMobileError("USER_REJECTED", "no"))],
  ])("records a transaction as pending in this tab until it is %s", async (_, settle) => {
    sessionStorage.clear();
    const { client, mobile } = setup();
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    mobile.signAndBroadcast.mockReturnValue(new Promise((res, rej) => ((resolve = res), (reject = rej))));

    const response = client.sendTransaction(REQUEST);
    expect(readPendingBroadcasts()).toHaveLength(1);

    settle(resolve, reject);
    await response;
    expect(readPendingBroadcasts()).toEqual([]);
  });

  it("sends and reports the result even when the tab cannot store its record", async () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const { client, mobile } = setup();
    mobile.signAndBroadcast.mockResolvedValue({ hash: "HASH" });

    expect(await client.sendTransaction(REQUEST)).toMatchObject({ code: 0, data: { hash: "HASH" } });
    expect(mobile.signAndBroadcast).toHaveBeenCalledTimes(1);
  });

  it("does not send without a session, so the transaction is known not to be on chain", async () => {
    const { client, mobile } = setup(null);

    const response = await client.sendTransaction(REQUEST);

    expect(mobile.signAndBroadcast).not.toHaveBeenCalled();
    expect(response).toMatchObject({ code: 1000, type: "NOT_CONNECTED" });
    expect(toTxOutcome(response).kind).toBe("error");
  });
});
