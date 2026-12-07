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
        gasFee: 200000,
        gasWanted: 2000000000,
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
