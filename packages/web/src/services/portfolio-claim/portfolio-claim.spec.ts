import { WalletClient } from "@common/clients/wallet-client";
import { AccountInfo, isContractMessage } from "@common/clients/wallet-client/protocols";
import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";
import { TransactionServiceImpl } from "@services/transaction/transaction-service-impl";

jest.mock("@adena-wallet/sdk", () => ({
  makeMsgCallMessage: (value: unknown) => ({ type: "/vm.m_call", value }),
  makeMsgRunMessage: (value: unknown) => ({ type: "/vm.m_run", value }),
  makeMsgSendMessage: (value: unknown) => ({ type: "/bank.MsgSend", value }),
}));

jest.mock("@constants/environment.constant", () => ({
  PACKAGE_POSITION_PATH: "position_path",
  PACKAGE_STAKER_PATH: "staker_path",
  PACKAGE_GOVERNANCE_STAKER_PATH: "governance_path",
  PACKAGE_LAUNCHPAD_PATH: "launchpad_path",
  PACKAGE_EMISSION_PATH: "emission_path",
  GNS_TOKEN_PATH: "gns",
  XGNS_TOKEN_PATH: "xgns",
  WRAPPED_GNOT_PATH: "wugnot",
}));

import { preparePortfolioClaim } from "./portfolio-claim";

const account: AccountInfo = {
  address: "g1caller",
  chainId: "test-chain",
  status: "ACTIVE",
  coins: "100000000ugnot",
  accountNumber: "9007199254740993",
  sequence: "9007199254740995",
  publicKey: { "@type": "/tm.PubKeySecp256k1", value: "AtGyA6l3UIrUup5z7yXo90bXDcXUOmLiK34YPffgQ6pA" },
};

const target: PortfolioRewardClaimTarget = { id: "fee-1", type: "LP_FEE", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] };

function setup() {
  const provider = {
    getCurrentConsensusParams: jest.fn().mockResolvedValue({
      block: { maxTxBytes: 100000, maxDataBytes: 1000000, maxGas: 10000000, maxBlockBytes: 1000000, timeIotaMs: 1 },
    }),
    getGasPriceExact: jest.fn().mockResolvedValue("0.1"),
    simulateTx: jest.fn().mockResolvedValue({ gasUsed: "1000", storageDeposit: "0" }),
  };
  const transactionService = new TransactionServiceImpl(null, {} as WalletClient);
  const createDocument = jest.spyOn(transactionService, "createDocument");
  const prepare = (targets: PortfolioRewardClaimTarget[] = [target], claimAll = false, adena = false) => preparePortfolioClaim({
    targets,
    account,
    claimAll,
    adena,
    provider: provider as unknown as GnoProvider,
    transactionService,
  });
  return { provider, createDocument, prepare };
}

it.each([
  [3_000_000_000, true, true, 2_000_000_000],
  [1_500_000_000, true, true, 1_500_000_000],
  [-1, true, true, 2_000_000_000],
  [3_000_000_000, true, false, 3_000_000_000],
  [3_000_000_000, false, true, 3_000_000_000],
] as const)("chooses estimate gas for max=%s claimAll=%s adena=%s", async (maxGas, all, adena, expected) => {
  const { prepare, provider } = setup();
  provider.getCurrentConsensusParams.mockResolvedValue({ block: { maxGas, maxTxBytes: 100000, maxDataBytes: 100000 } });
  provider.simulateTx.mockResolvedValue({ gasUsed: String(expected), storageDeposit: "0" });
  const result = await prepare([target], all, adena);
  expect(provider.simulateTx.mock.calls[0][0].fee.gas_wanted).toBe(BigInt(expected));
  expect(result.status).toBe("ready");
  if (maxGas === 3_000_000_000 && all && adena) {
    expect(provider.simulateTx.mock.calls[1][0].fee.gas_wanted).toBe(2_400_000_000n);
  }
});

it("builds all reward actions, deduplicates shared targets and mint, and never collects principal", async () => {
  const { prepare, provider, createDocument } = setup();
  const result = await prepare([
    target,
    { ...target, id: "fee-alias" },
    { id: "stake", type: "LP_STAKING", positionId: "1", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] },
    { id: "gov-fee", type: "GOV_PROTOCOL", tokenPath: "token-a" },
    { id: "gov-emission", type: "GOV_EMISSION" },
    { id: "launch-fee", type: "LAUNCH_PROTOCOL", tokenPath: "token-b" },
    { id: "launch-emission", type: "LAUNCH_EMISSION" },
    { id: "deposit", type: "LAUNCH_DEPOSIT", depositId: "42" },
  ]);

  expect(result.status).toBe("ready");
  if (result.status !== "ready") return;
  const calls = result.claim.messages.filter(isContractMessage);
  expect(calls.map(message => [message.pkg_path, message.func, message.args])).toEqual([
    ["emission_path", "MintAndDistributeGns", []],
    ["position_path", "CollectFee", ["1"]],
    ["staker_path", "CollectReward", ["1"]],
    ["governance_path", "CollectProtocolFeeReward", ["token-a"]],
    ["governance_path", "CollectEmissionReward", []],
    ["launchpad_path", "CollectProtocolFeeReward", ["token-b"]],
    ["launchpad_path", "CollectEmissionReward", []],
    ["launchpad_path", "CollectRewardByDepositId", ["42"]],
  ]);
  expect(calls.some(message => message.func === "CollectDepositGns")).toBe(false);
  // One aggregate estimate and one final-fee simulation, regardless of target count.
  expect(provider.simulateTx).toHaveBeenCalledTimes(2);
  expect(createDocument).toHaveBeenCalledTimes(1);
  expect(createDocument.mock.calls[0][0].messages).toEqual(result.claim.messages);
  const simulated = provider.simulateTx.mock.calls.map(([tx]) => tx);
  expect(simulated.every(tx => tx.signatures.length === 1 && tx.signatures[0].signature.length === 0)).toBe(true);
  expect(simulated.at(-1).fee.gas_wanted).toBe(BigInt(result.claim.gasWanted));
  expect(simulated.at(-1).fee.gas_fee).toBe(`${result.claim.gasFee}ugnot`);
  expect(result.claim.gasWanted).toBe("1200");
  expect(result.claim.gasFee).toBe("144");
  expect(result.claim.document.account_number).toBe("9007199254740993");
  expect(result.claim.document.sequence).toBe("9007199254740995");
});

it("uses the active chain gas cap and exactly two simulations for an individual claim", async () => {
  const { prepare, provider } = setup();
  provider.getCurrentConsensusParams.mockResolvedValue({
    block: { maxTxBytes: 100000, maxDataBytes: 1000000, maxGas: 3000000000, maxBlockBytes: 1000000, timeIotaMs: 1 },
  });
  await expect(prepare()).resolves.toMatchObject({ status: "ready" });
  expect(provider.simulateTx).toHaveBeenCalledTimes(2);
  expect(provider.simulateTx.mock.calls[0][0].fee.gas_wanted).toBe(3000000000n);
});

it("preserves the legacy LP reward calls for wrapped and native GNOT without approvals or unwraps", async () => {
  const { prepare } = setup();
  const result = await prepare([
    { ...target, tokenPath: "wugnot" },
    { id: "stake", type: "LP_STAKING", positionId: "1", tokenPath: "ugnot", tokenAmounts: [{ tokenPath: "ugnot", amount: "1" }] },
  ]);
  expect(result.status).toBe("ready");
  if (result.status !== "ready") return;
  expect(result.claim.messages.filter(isContractMessage).map(message => [message.func, message.send])).toEqual([
    ["CollectFee", ""],
    ["CollectReward", ""],
  ]);
});

it("refuses malformed targets instead of silently skipping them", async () => {
  const { prepare, provider } = setup();
  await expect(prepare([{ id: "bad", type: "LAUNCH_DEPOSIT" }])).rejects.toMatchObject({ kind: "simulation" });
  expect(provider.simulateTx).not.toHaveBeenCalled();
});

it("reports a true serialized transaction size limit before simulating or signing", async () => {
  const { prepare, provider } = setup();
  provider.getCurrentConsensusParams.mockResolvedValue({
    block: { maxTxBytes: 1, maxDataBytes: 100000, maxGas: 10000000, maxBlockBytes: 100000, timeIotaMs: 1 },
  });
  await expect(prepare()).resolves.toEqual({ status: "limit" });
  expect(provider.simulateTx).not.toHaveBeenCalled();
});

it("reports out of gas as a limit only when simulation used the chain's maximum block gas", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx.mockRejectedValue(new Error("Failed to simulate the transaction: /std.OutOfGasError"));
  await expect(prepare()).resolves.toEqual({ status: "limit" });

  provider.getCurrentConsensusParams.mockResolvedValue({
    block: { maxTxBytes: 100000, maxDataBytes: 100000, maxGas: -1, maxBlockBytes: 100000, timeIotaMs: 1 },
  });
  await expect(prepare()).rejects.toMatchObject({ kind: "simulation" });
});

it("does not call an out-of-gas final simulation a chain limit below the block maximum", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx
    .mockResolvedValueOnce({ gasUsed: "1000", storageDeposit: "0" })
    .mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.OutOfGasError"));
  await expect(prepare()).rejects.toMatchObject({ kind: "simulation" });
  expect(provider.simulateTx).toHaveBeenCalledTimes(2);
  expect(provider.simulateTx.mock.calls[1][0].fee.gas_wanted).toBe(1200n);
});

it.each([
  ["first simulation at the maximum", 10000000, false],
  ["first simulation with unbounded block gas", -1, false],
  ["final simulation below the maximum", 10000000, true],
  ["final simulation with unbounded block gas", -1, true],
])("routes Claim All out of gas in %s to split guidance", async (_label, maxGas, final) => {
  const { prepare, provider } = setup();
  provider.getCurrentConsensusParams.mockResolvedValue({
    block: { maxTxBytes: 100000, maxDataBytes: 100000, maxGas, maxBlockBytes: 100000, timeIotaMs: 1 },
  });
  if (final) provider.simulateTx.mockResolvedValueOnce({ gasUsed: "1000", storageDeposit: "0" });
  provider.simulateTx.mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.OutOfGasError"));
  await expect(prepare([target], true)).resolves.toEqual({ status: "limit" });
  expect(provider.simulateTx).toHaveBeenCalledTimes(final ? 2 : 1);
});

it("keeps unrelated Claim All simulation failures as errors", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx.mockRejectedValueOnce(new Error("Failed to simulate the transaction: /vm.OtherError"));
  await expect(prepare([target], true)).rejects.toMatchObject({ kind: "simulation" });
});

it("detects the aggregate gas limit before any transaction is sent", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx.mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.OutOfGasError"));
  await expect(prepare([target, { id: "2", type: "LAUNCH_DEPOSIT", depositId: "2" }]))
    .resolves.toEqual({ status: "limit" });
  expect(provider.simulateTx).toHaveBeenCalledTimes(1);
  expect(provider.simulateTx.mock.calls[0][0].messages).toHaveLength(2);
});

it("does not mistake RPC failures or insufficient funds for a transaction limit", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx.mockRejectedValueOnce(new Error("RPC timeout"));
  await expect(prepare()).rejects.toMatchObject({ kind: "rpc" });
  provider.simulateTx.mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.InsufficientFundsError"));
  await expect(prepare()).rejects.toMatchObject({ kind: "insufficient" });
});

it("checks affordability again with the exact fee before allowing submission", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx
    .mockResolvedValueOnce({ gasUsed: "1000", storageDeposit: "0" })
    .mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.InsufficientFundsError"));
  await expect(prepare()).rejects.toMatchObject({ kind: "insufficient" });
  expect(provider.simulateTx).toHaveBeenCalledTimes(2);
  const [estimate, priced] = provider.simulateTx.mock.calls.map(([tx]) => tx);
  expect(estimate.messages).toEqual(priced.messages);
  expect(estimate.fee.gas_fee).toBe("1ugnot");
  expect(priced.fee.gas_fee).toBe("144ugnot");
});

it("does not call an unchanged one-ugnot final fee a fee shortage", async () => {
  const { prepare, provider } = setup();
  provider.getGasPriceExact.mockResolvedValue("0.00001");
  provider.simulateTx
    .mockResolvedValueOnce({ gasUsed: "1000", storageDeposit: "0" })
    .mockRejectedValueOnce(new Error("Failed to simulate the transaction: /std.InsufficientFundsError"));
  await expect(prepare()).rejects.toMatchObject({ kind: "insufficient" });
});

it("does not call a final simulation RPC failure a fee shortage", async () => {
  const { prepare, provider } = setup();
  provider.simulateTx
    .mockResolvedValueOnce({ gasUsed: "1000", storageDeposit: "0" })
    .mockRejectedValueOnce(new Error("RPC timeout"));
  await expect(prepare()).rejects.toMatchObject({ kind: "rpc" });
});
