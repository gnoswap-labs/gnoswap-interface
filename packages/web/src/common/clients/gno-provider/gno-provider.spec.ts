import { ResponseDeliverTx, Tx } from "@gnolang/tm2-js-client";
import { Tm2Client } from "@gnolang/tm2-rpc";

import { GnoProvider } from "./gno-provider";

const mockStatus = jest.fn();

jest.mock("@gnolang/tm2-rpc", () => ({
  Tm2Client: {
    create: jest.fn(async () => ({
      status: mockStatus,
    })),
  },
}));

const response = (data = "", value = new Uint8Array()) => ({
  responseBase: { data: new TextEncoder().encode(data), events: [], log: "", info: "" },
  key: new Uint8Array(),
  value,
  height: 0n,
});

const providerFor = async (reply: unknown) => {
  const abciQuery = jest.fn().mockResolvedValue(reply);
  (Tm2Client.create as jest.Mock).mockResolvedValueOnce({ status: mockStatus, abciQuery });
  return { provider: await GnoProvider.create("https://rpc.example.com"), abciQuery };
};

describe("GnoProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStatus.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("creates a provider without waiting on a status RPC round trip", async () => {
    const provider = await GnoProvider.create("https://rpc.example.com");

    expect(provider).toBeInstanceOf(GnoProvider);
    expect(Tm2Client.create).toHaveBeenCalledTimes(1);
    expect(mockStatus).not.toHaveBeenCalled();
  });

  it("resolves verifyConnection when status succeeds", async () => {
    mockStatus.mockResolvedValueOnce({ node_info: { network: "test4" } });

    const provider = await GnoProvider.create("https://rpc.example.com");
    await expect(provider.verifyConnection()).resolves.toBeUndefined();
    expect(mockStatus).toHaveBeenCalledTimes(1);
  });

  it("rejects verifyConnection when status fails or times out", async () => {
    jest.useFakeTimers();
    mockStatus.mockReturnValueOnce(new Promise(() => undefined));

    const provider = await GnoProvider.create("https://rpc.example.com", { connectTimeoutMs: 1_000 });
    const verification = provider.verifyConnection();

    jest.advanceTimersByTime(1_000);

    await expect(verification).rejects.toThrow("Timed out connecting to the RPC node at https://rpc.example.com");
  });
});

describe("GnoProvider exact RPC values", () => {
  it("reads the original bank balance rather than the SDK's number", async () => {
    const { provider, abciQuery } = await providerFor(response("\"9007199254740993ugnot,13ugns\""));
    await expect(provider.getBalanceRaw("g1user", "ugnot")).resolves.toBe("9007199254740993");
    await expect(provider.getBalanceRaw("g1user", "ugns")).resolves.toBe("13");
    await expect(provider.getBalanceRaw("g1user", "other")).resolves.toBe("0");
    expect(abciQuery).toHaveBeenCalledWith(expect.objectContaining({ path: "bank/balances/g1user" }));
  });

  it("returns a string zero when a successful bank response has no data", async () => {
    const { provider } = await providerFor(response());
    await expect(provider.getBalanceRaw("g1user", "ugnot")).resolves.toBe("0");
  });

  it.each(["", "\"42ugnot\""])("propagates an ABCI error even when bank data is %p", async data => {
    const reply = response(data);
    const { provider } = await providerFor({
      ...reply,
      responseBase: {
        ...reply.responseBase,
        error: { "@type": "/abci.StringError", value: "bank query failed" },
      },
    });
    await expect(provider.getBalanceRaw("g1user", "ugnot")).rejects.toThrow("bank query failed");
  });

  it("preserves protobuf gas and large storage deposits in simulation", async () => {
    const coin = new TextEncoder().encode("9007199254740993ugnot");
    const event = new Uint8Array([0x12, coin.length, ...coin]);
    const value = ResponseDeliverTx.encode(ResponseDeliverTx.create({
      gas_used: 9007199254740993n,
      response_base: { events: [{ type_url: "/tm.StorageDepositEvent", value: event }] },
    })).finish();
    const { provider } = await providerFor(response("", value));
    const tx = Tx.create({});
    await expect(provider.simulateTxCost(tx)).resolves.toEqual({
      gasUsed: "9007199254740993",
      storageDeposit: "9007199254740993",
    });
    await expect(provider.estimateGas(tx)).resolves.toBe(9007199254740993n);
  });

  it("prices from exact coin and gas integers and rejects an unsafe numeric denominator", async () => {
    const exact = await providerFor(response("{\"gas\":\"3\",\"price\":\"9007199254740993ugnot\"}"));
    await expect(exact.provider.getGasPriceExact()).resolves.toBe("3002399751580331");
    await expect(exact.provider.getGasPricePerUnit(42)).resolves.toBe(3002399751580331);
    expect(exact.abciQuery).toHaveBeenLastCalledWith(expect.objectContaining({ path: "auth/gasprice", height: 42 }));
    const unsafe = await providerFor(response("{\"gas\":9007199254740993,\"price\":\"1ugnot\"}"));
    await expect(unsafe.provider.getGasPriceExact()).rejects.toThrow("safe non-negative integer");
  });
});
