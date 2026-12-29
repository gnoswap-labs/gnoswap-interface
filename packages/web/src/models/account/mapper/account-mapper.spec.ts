import { AccountMapper } from "./account-mapper";

it("keeps the account number and sequence as exact strings", () => {
  const account = AccountMapper.fromResponse({
    code: 0,
    status: "success",
    type: "GET_ACCOUNT",
    message: "Get account.",
    data: {
      status: "ACTIVE",
      address: "g1ffzxha57dh0qgv9ma5v393ur0zexfvp6lsjpae",
      coins: "1000000000ugnot",
      publicKey: { "@type": "----", value: "----" },
      accountNumber: "9007199254740993",
      sequence: "9007199254740995",
      chainId: "test3",
    },
  });

  expect(account.accountNumber).toBe("9007199254740993");
  expect(account.sequence).toBe("9007199254740995");
});
