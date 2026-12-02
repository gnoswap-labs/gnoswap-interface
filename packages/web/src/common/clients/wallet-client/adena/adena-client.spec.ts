import { AdenaClient } from "./adena-client";

describe("Adena reposition request", () => {
  it("preserves the ordered approval and reposition messages without retrying a failed request", async () => {
    const previousAdena = window.adena;
    const doContract = jest.fn().mockResolvedValue({
      code: 4001,
      status: "failure",
      type: "TRANSACTION_FAILED",
      message: "out of gas",
      data: { hash: "failed-hash" },
    });
    window.adena = { DoContract: doContract };
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const approval = {
        caller: "g1owner",
        send: "",
        pkg_path: "gno.land/r/token",
        func: "Approve",
        args: ["g1pool", "123456"],
      };
      const reposition = {
        caller: "g1owner",
        send: "",
        max_deposit: "100ugnot",
        pkg_path: "gno.land/r/gnoswap/position",
        func: "Reposition",
        args: ["164", "-100", "100", "123456", "789012", "122000", "780000", "1796195398"],
      };
      const result = await new AdenaClient("Executed through gnoswap.io").sendTransaction({
        messages: [approval, reposition],
        gasFee: "200000",
        gasWanted: "2000000000",
      });

      expect(result.code).toBe(4001);
      expect(doContract).toHaveBeenCalledTimes(1);
      expect(doContract).toHaveBeenCalledWith({
        messages: [
          { type: "/vm.m_call", value: approval },
          { type: "/vm.m_call", value: reposition },
        ],
        gasFee: 200000,
        gasWanted: 2000000000,
        memo: "Executed through gnoswap.io",
      }, { withNotification: false, isVisibleResult: false });
    } finally {
      window.adena = previousAdena;
      log.mockRestore();
    }
  });
});

const account = {
  status: "ACTIVE",
  address: "g1user",
  coins: "0ugnot",
  publicKey: { "@type": "", value: "" },
  accountNumber: "9007199254740993",
  sequence: "9007199254740995",
  chainId: "test",
};

describe("AdenaClient integer boundaries", () => {
  let previousAdena: typeof window.adena;

  beforeEach(() => {
    previousAdena = window.adena;
  });

  afterEach(() => {
    window.adena = previousAdena;
  });

  it("retains account number and sequence supplied as strings", async () => {
    window.adena = {
      GetAccount: jest.fn().mockResolvedValue({ code: 0, status: "success", type: "GET_ACCOUNT", message: "", data: account }),
    };
    const result = await new AdenaClient().getAccount();
    expect(result.data?.accountNumber).toBe("9007199254740993");
    expect(result.data?.sequence).toBe("9007199254740995");
  });

  it("rejects account values the extension already rounded", async () => {
    window.adena = {
      GetAccount: jest.fn().mockResolvedValue({
        code: 0, status: "success", type: "GET_ACCOUNT", message: "", data: { ...account, sequence: 9007199254740992 },
      }),
    };
    await expect(new AdenaClient().getAccount()).rejects.toThrow("safe non-negative integer");
  });

  it("rejects unsupported fee and gas values before invoking DoContract", () => {
    const DoContract = jest.fn();
    window.adena = { DoContract };
    const client = new AdenaClient();
    expect(() => client.sendTransaction({ messages: [], gasFee: "9007199254740993" })).toThrow("safe integer");
    expect(() => client.sendTransaction({ messages: [], gasFee: "1", gasWanted: "9007199254740993" })).toThrow("safe integer");
    expect(DoContract).not.toHaveBeenCalled();
  });
});
