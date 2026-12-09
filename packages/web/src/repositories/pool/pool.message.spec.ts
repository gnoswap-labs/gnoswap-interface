import type { TokenModel } from "@models/token/token-model";

jest.mock("@constants/environment.constant", () => ({
  PACKAGE_GRC20_REGISTRY_PATH: "grc20reg_path",
  GNS_TOKEN_PATH: "gns_token_path",
  PACKAGE_POOL_ADDRESS: "pool_address",
  PACKAGE_POOL_PATH: "pool_path",
  PACKAGE_POSITION_PATH: "position_path",
  PACKAGE_STAKER_ADDRESS: "staker_address",
  PACKAGE_STAKER_PATH: "staker_path",
  WRAPPED_GNOT_PATH: "wugnot",
  WRAPPED_GNOT_PACKAGE_PATH: "wugnot",
}));

import { isTransactionCallMessage } from "@common/clients/wallet-client/transaction-messages/common";
import { makeExpectedApproveRunMessage } from "@common/clients/wallet-client/transaction-messages/run.test-fixtures";
import {
  makeCreateExternalIncentiveMessageWithApproves,
  makeCreatePoolMessageWithApproves,
  makePositionMintMessageWithApproves,
} from "@repositories/pool/pool.message";
import { tickToSqrtPriceX96 } from "@utils/math.utils";
import { withTokenRouteMetadata } from "@utils/token-utils";

const createTokenModel = (
  path: string,
  type: TokenModel["type"] = "GRC20",
  overrides?: Partial<TokenModel>,
): TokenModel => ({
  path,
  type,
  chainId: "dev.gnoswap",
  createdAt: "2024-01-24T15:12:21Z",
  name: path,
  symbol: path,
  displaySymbol: path,
  decimals: 6,
  logoURI: "",
  priceID: path,
  ...overrides,
});

const routedNativeGnot = createTokenModel("ugnot", "Native", {
  wrappedPath: "wugnot",
  pkgPath: "wugnot_package",
  routes: { funcs: { approve: { name: "Approve", args: ["$spender", "$amount"] } } },
});

describe("pool.message.ts", () => {
  it("approves mint tokens using exact desired raw amounts", async () => {
    const caller = "caller";
    const fetchAllowance = jest.fn(async () => 0n);

    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: createTokenModel("tokenA_path"),
        tokenB: createTokenModel("tokenB_path"),
        feeTier: "FEE_3000",
        tokenAAmount: "1.25",
        tokenBAmount: "3",
        minTick: -10,
        maxTick: 10,
        slippage: 0,
        caller,
        referrerAddress: null,
      },
      fetchAllowance,
    );

    expect(messages[0]).toEqual(
      makeExpectedApproveRunMessage({
        caller,
        approves: [
          { tokenPath: "tokenA_path", spenderAddress: "pool_address", amount: "1250000" },
          { tokenPath: "tokenB_path", spenderAddress: "pool_address", amount: "3000000" },
        ],
      }),
    );

    const mintMessage = messages.filter(isTransactionCallMessage).find(message => message.func === "Mint");

    expect(mintMessage).toMatchObject({
      caller,
      pkg_path: "position_path",
      func: "Mint",
    });
    expect(mintMessage?.args?.slice(0, 7)).toEqual([
      "tokenA_path",
      "tokenB_path",
      "3000",
      "-10",
      "10",
      "1250000",
      "3000000",
    ]);
  });

  it.each([
    [1000000000000000001n, true],
    [1000000000000000002n, false],
  ])("checks whether allowance %s covers the exact mint spend", async (allowance, shouldApprove) => {
    const amount = "1000000000000000002";
    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: createTokenModel("tokenA_path", "GRC20", { decimals: 0 }),
        tokenB: createTokenModel("tokenB_path"),
        feeTier: "FEE_3000",
        tokenAAmount: amount,
        tokenBAmount: "0",
        minTick: -60,
        maxTick: 60,
        slippage: 0,
        caller: "caller",
        referrerAddress: null,
      },
      async () => allowance,
    );
    const mint = messages.filter(isTransactionCallMessage).at(-1);
    expect(mint?.func).toBe("Mint");
    expect(mint?.args?.slice(5, 9)).toEqual([amount, "0", amount, "0"]);
    expect(messages.slice(0, -1)).toEqual(
      shouldApprove
        ? [
            makeExpectedApproveRunMessage({
              caller: "caller",
              approves: [{ tokenPath: "tokenA_path", spenderAddress: "pool_address", amount }],
            }),
          ]
        : [],
    );
  });

  it("uses a MsgCall to approve wUGNOT after the pool-add page displays it as GNOT", async () => {
    const wrappedGnot = createTokenModel("wugnot", "GRC20", {
      wrappedPath: "",
      pkgPath: "wugnot_package",
      routes: { funcs: { approve: { name: "Approve", args: ["$spender", "$amount"] } } },
    });
    const nativeGnot = createTokenModel("ugnot", "Native", { wrappedPath: "wugnot" });
    const gns = createTokenModel("gns_token_path", "GRC20", {
      pkgPath: "gns_package",
      routes: { funcs: { approve: { name: "Approve", args: ["$spender", "$amount"] } } },
    });
    // The pool-add URL selects wUGNOT, then replaces only its display fields and path with native GNOT.
    const displayedGnot = {
      ...wrappedGnot,
      path: nativeGnot.path,
      wrappedPath: wrappedGnot.path,
      name: nativeGnot.name,
      symbol: nativeGnot.symbol,
      displaySymbol: nativeGnot.displaySymbol,
      logoURI: nativeGnot.logoURI,
    };
    const tokens = [nativeGnot, wrappedGnot, gns];
    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: withTokenRouteMetadata(displayedGnot, tokens),
        tokenB: withTokenRouteMetadata(gns, tokens),
        feeTier: "FEE_3000",
        tokenAAmount: "1",
        tokenBAmount: "1",
        minTick: -66000,
        maxTick: -52140,
        slippage: 0,
        caller: "caller",
        referrerAddress: null,
      },
      jest.fn(async () => 0n),
    );

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          caller: "caller",
          pkg_path: "wugnot_package",
          func: "Approve",
          args: ["pool_address", "1000000"],
        }),
      ]),
    );
  });

  it("uses the given start price as is, whichever order the token pair is passed in", async () => {
    const caller = "caller";
    const fetchAllowance = jest.fn(async () => 0n);
    const request = {
      gnsToken: createTokenModel("gns_token_path"),
      feeTier: "FEE_3000" as const,
      startTick: 1234,
      createPoolFee: "0",
      caller,
    };

    const orderedMessages = await makeCreatePoolMessageWithApproves(
      { ...request, tokenA: createTokenModel("tokenA_path"), tokenB: createTokenModel("tokenB_path") },
      fetchAllowance,
    );
    const reversedMessages = await makeCreatePoolMessageWithApproves(
      { ...request, tokenA: createTokenModel("tokenB_path"), tokenB: createTokenModel("tokenA_path") },
      fetchAllowance,
    );

    const orderedArgs = orderedMessages
      .filter(isTransactionCallMessage)
      .find(message => message.func === "CreatePool")?.args;
    const reversedArgs = reversedMessages
      .filter(isTransactionCallMessage)
      .find(message => message.func === "CreatePool")?.args;

    expect(orderedArgs?.slice(0, 3)).toEqual(["tokenA_path", "tokenB_path", "3000"]);
    expect(reversedArgs).toEqual(orderedArgs);
  });

  it("uses the exact starting tick and full raw creation fee", async () => {
    const request = {
      tokenA: createTokenModel("tokenA_path"),
      tokenB: createTokenModel("tokenB_path"),
      gnsToken: createTokenModel("gns_token_path", "GRC20", {
        pkgPath: "gns_package",
        routes: { funcs: { approve: { name: "Approve", args: ["$spender", "$amount"] } } },
      }),
      feeTier: "FEE_3000" as const,
      startTick: 0,
      createPoolFee: "9007199254740993",
      caller: "caller",
    };
    const below = await makeCreatePoolMessageWithApproves(request, jest.fn(async () => 0n));
    const above = await makeCreatePoolMessageWithApproves(
      { ...request, startTick: 1 },
      jest.fn(async () => 0n),
    );
    expect(below.filter(isTransactionCallMessage).find(message => message.func === "Approve")?.args)
      .toEqual(["pool_address", "9007199254740993"]);
    expect(below.filter(isTransactionCallMessage).find(message => message.func === "CreatePool")?.args?.[3])
      .toBe(tickToSqrtPriceX96(0).toString());
    expect(above.filter(isTransactionCallMessage).find(message => message.func === "CreatePool")?.args?.[3])
      .toBe(tickToSqrtPriceX96(1).toString());
  });

  it("reorders mint token paths and amounts by the sorted token pair", async () => {
    const caller = "caller";
    const fetchAllowance = jest.fn(async () => 0n);

    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: createTokenModel("tokenB_path"),
        tokenB: createTokenModel("tokenA_path"),
        feeTier: "FEE_3000",
        tokenAAmount: "3",
        tokenBAmount: "1.25",
        minTick: -10,
        maxTick: 20,
        slippage: 1,
        caller,
        referrerAddress: null,
      },
      fetchAllowance,
    );

    const mintMessage = messages.filter(isTransactionCallMessage).find(message => message.func === "Mint");

    expect(mintMessage?.args?.slice(0, 9)).toEqual([
      "tokenA_path",
      "tokenB_path",
      "3000",
      "-10",
      "20",
      "1250000",
      "3000000",
      "1237500",
      "2970000",
    ]);
  });

  it("keeps exact mint amounts and floors the slippage minimum in raw units", async () => {
    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: createTokenModel("tokenA_path"),
        tokenB: createTokenModel("tokenB_path", "GRC20", { decimals: 18 }),
        feeTier: "FEE_3000",
        tokenAAmount: "9007199254.740993",
        tokenBAmount: "0.000000000000000001",
        minTick: -60,
        maxTick: 60,
        slippage: 0.5,
        caller: "caller",
        referrerAddress: null,
      },
      jest.fn(async () => 0n),
    );
    const mint = messages.filter(isTransactionCallMessage).find(message => message.func === "Mint");
    expect(mint?.args?.slice(5, 9)).toEqual(["9007199254740993", "1", "8962163258467288", "0"]);
  });

  it("sums GNS incentive reward and creation deposit approvals for the same spender", async () => {
    const caller = "caller";
    const gnsToken = {
      ...createTokenModel("gns_token_path"),
      pkgPath: "gns_package_path",
      routes: { funcs: { approve: { name: "Approve", args: ["$spender", "$amount"] } } },
    };
    const fetchAllowance = jest.fn(async () => 0n);

    const messages = await makeCreateExternalIncentiveMessageWithApproves(
      {
        poolPath: "pool_path",
        rewardToken: createTokenModel("gns_token_path"),
        gnsToken,
        rewardAmount: "250",
        incentiveCreationDepositGnsAmount: "1500000000",
        startTime: 100,
        endTime: 200,
        caller,
      },
      fetchAllowance,
    );
    expect(messages[0]).toMatchObject({
      caller,
      pkg_path: "gns_package_path",
      func: "Approve",
      args: ["staker_address", "1750000000"],
    });
    expect(messages[1]).toMatchObject({
      caller,
      pkg_path: "staker_path",
      func: "CreateExternalIncentive",
      args: ["pool_path", "gns_token_path", "250000000", "100", "200"],
    });
  });

  it("uses wrapped GNOT route metadata for native GNOT mint approvals", async () => {
    const messages = await makePositionMintMessageWithApproves(
      {
        tokenA: routedNativeGnot,
        tokenB: createTokenModel("tokenB_path"),
        feeTier: "FEE_3000",
        tokenAAmount: "1.25",
        tokenBAmount: "0",
        minTick: -10,
        maxTick: 10,
        slippage: 0,
        caller: "caller",
        referrerAddress: null,
      },
      jest.fn(async () => 0n),
    );

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pkg_path: "wugnot_package",
          func: "Approve",
          args: ["pool_address", "1250000"],
        }),
      ]),
    );
    expect(messages).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pkg_path: "wugnot_package",
          func: "Approve",
          args: ["pool_address", "0"],
        }),
      ]),
    );
  });

  it("uses wrapped GNOT route metadata for native GNOT incentive approvals", async () => {
    const messages = await makeCreateExternalIncentiveMessageWithApproves(
      {
        poolPath: "pool_path",
        rewardToken: routedNativeGnot,
        gnsToken: createTokenModel("gns_token_path"),
        rewardAmount: "1.25",
        incentiveCreationDepositGnsAmount: "0",
        startTime: 100,
        endTime: 200,
        caller: "caller",
      },
      jest.fn(async () => 0n),
    );

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pkg_path: "wugnot_package",
          func: "Approve",
          args: ["staker_address", "1250000"],
        }),
      ]),
    );
    expect(messages).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pkg_path: "wugnot_package",
          func: "Approve",
          args: ["staker_address", "0"],
        }),
      ]),
    );
  });
});
