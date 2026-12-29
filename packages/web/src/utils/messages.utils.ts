import { ContractMessage, EMessageType } from "src/types/transaction-messages.types";
import { MsgCall, MsgSend, MsgAddPackage, MsgRun } from "@gnolang/gno-js-client";

/**
 * Handlers for filling in missing caller/sender addresses in {@link ContractMessage}s.
 *
 * These are typically used when constructing a transaction to ensure that
 * messages always include a valid `caller`, `from_address`, or `creator`
 * (depending on the message type).
 *
 * @internal
 */
const callerFillHandlers: Record<EMessageType, (message: ContractMessage, currentAddress: string) => ContractMessage> =
  {
    "/bank.MsgSend": (message, currentAddress) => {
      const value = message.value as MsgSend;
      return {
        ...message,
        value: { ...value, from_address: value.from_address || currentAddress },
      };
    },
    "/vm.m_call": (message, currentAddress) => {
      const value = message.value as MsgCall;
      return {
        ...message,
        value: { ...value, caller: value.caller || currentAddress },
      };
    },
    "/vm.m_addpkg": (message, currentAddress) => {
      const value = message.value as MsgAddPackage;
      return {
        ...message,
        value: { ...value, creator: value.creator || currentAddress },
      };
    },
    "/vm.m_run": (message, currentAddress) => {
      const value = message.value as MsgRun;
      return {
        ...message,
        value: { ...value, caller: value.caller || currentAddress },
      };
    },
  };

/**
 * Ensures that messages in a transaction contain the proper caller/sender address.
 *
 * @param messages - Array of blockchain messages
 * @param currentAddress - Default address to fill when missing
 * @returns A new array of {@link ContractMessage}s with updated sender/caller fields
 *
 * @example
 * ```ts
 * const msgs = mappedDocumentMessagesWithCaller(doc.msgs, "g1myaddress");
 * console.log(msgs[0].value.from_address); // => "g1myaddress"
 * ```
 *
 * @remarks
 * - Delegates to {@link callerFillHandlers} for each message type.
 * - Filters out `null` values to guarantee the result is an array of {@link ContractMessage}.
 */
export function mappedDocumentMessagesWithCaller(
  messages: ContractMessage[],
  currentAddress: string,
): ContractMessage[] {
  return (messages || [])
    .map(message => {
      const handler = callerFillHandlers[message.type as EMessageType];
      return handler ? handler(message, currentAddress) : null;
    })
    .filter((m): m is ContractMessage => m !== null);
}
