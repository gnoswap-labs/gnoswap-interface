import { mappedDocumentMessagesWithCaller } from "./messages.utils";
import { ContractMessage } from "src/types/transaction-messages.types";
import { MsgCall, MsgSend, MsgAddPackage, MsgRun } from "@gnolang/gno-js-client";

describe("messages.utils", () => {
  describe("mappedDocumentMessagesWithCaller", () => {
    const currentAddress = "g1currentuser";

    it("should add caller to MsgCall if not present", () => {
      const msgCall: ContractMessage = {
        type: "/vm.m_call",
        value: {
          caller: "",
          send: "",
          max_deposit: "",
          pkg_path: "gno.land/r/demo/foo",
          func: "bar",
          args: [],
        } as MsgCall,
      };

      const result = mappedDocumentMessagesWithCaller([msgCall], currentAddress);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe("/vm.m_call");
      expect((result[0].value as MsgCall).caller).toBe(currentAddress);
    });

    it("should preserve existing caller in MsgCall", () => {
      const existingCaller = "g1existingcaller";
      const msgCall: ContractMessage = {
        type: "/vm.m_call",
        value: {
          caller: existingCaller,
          send: "",
          max_deposit: "",
          pkg_path: "gno.land/r/demo/foo",
          func: "bar",
          args: [],
        } as MsgCall,
      };

      const result = mappedDocumentMessagesWithCaller([msgCall], currentAddress);

      expect((result[0].value as MsgCall).caller).toBe(existingCaller);
    });

    it("should add from_address to MsgSend if not present", () => {
      const msgSend: ContractMessage = {
        type: "/bank.MsgSend",
        value: {
          from_address: "",
          to_address: "g1receiver",
          amount: "1000ugnot",
        } as MsgSend,
      };

      const result = mappedDocumentMessagesWithCaller([msgSend], currentAddress);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe("/bank.MsgSend");
      expect((result[0].value as MsgSend).from_address).toBe(currentAddress);
    });

    it("should add creator to MsgAddPackage if not present", () => {
      const msgAddPackage: ContractMessage = {
        type: "/vm.m_addpkg",
        value: {
          creator: "",
          package: {
            name: "test",
            path: "gno.land/p/demo/test",
            files: [],
          },
          send: "",
          max_deposit: "",
        } as MsgAddPackage,
      };

      const result = mappedDocumentMessagesWithCaller([msgAddPackage], currentAddress);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe("/vm.m_addpkg");
      expect((result[0].value as MsgAddPackage).creator).toBe(currentAddress);
    });

    it("should add caller to MsgRun if not present", () => {
      const msgRun: ContractMessage = {
        type: "/vm.m_run",
        value: {
          caller: "",
          send: "",
          max_deposit: "",
          max_send: "",
          package: {
            name: "test",
            path: "",
            files: [],
          },
        } as MsgRun,
      };

      const result = mappedDocumentMessagesWithCaller([msgRun], currentAddress);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe("/vm.m_run");
      expect((result[0].value as MsgRun).caller).toBe(currentAddress);
    });

    it("should handle empty messages array", () => {
      const result = mappedDocumentMessagesWithCaller([], currentAddress);
      expect(result).toEqual([]);
    });

    it("should handle multiple messages", () => {
      const messages: ContractMessage[] = [
        {
          type: "/bank.MsgSend",
          value: {
            from_address: "",
            to_address: "g1receiver",
            amount: "1000ugnot",
          } as MsgSend,
        },
        {
          type: "/vm.m_call",
          value: {
            caller: "",
            send: "",
            max_deposit: "",
            pkg_path: "gno.land/r/demo/foo",
            func: "bar",
            args: [],
          } as MsgCall,
        },
      ];

      const result = mappedDocumentMessagesWithCaller(messages, currentAddress);

      expect(result).toHaveLength(2);
      expect((result[0].value as MsgSend).from_address).toBe(currentAddress);
      expect((result[1].value as MsgCall).caller).toBe(currentAddress);
    });
  });
});
