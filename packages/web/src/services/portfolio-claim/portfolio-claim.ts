import BigNumber from "bignumber.js";

import { getGRC20Allowance } from "@common/clients/gno-provider";
import { GnoProvider } from "@common/clients/gno-provider/gno-provider";
import { AccountInfo, TransactionMessage } from "@common/clients/wallet-client/protocols";
import { DEFAULT_GAS_WANTED, GAS_WANTED_BUFFER_SAFE_MARGIN } from "@common/values";
import { Tx } from "@gnolang/tm2-js-client";
import type { BlockParams } from "@gnolang/tm2-rpc";
import { PortfolioRewardClaimTarget } from "@models/portfolio/portfolio-rewards-model";
import {
  makeCollectEmissionRewardMessages,
  makeCollectProtocolFeeRewardMessages,
} from "@repositories/governance/governance.message";
import {
  makeCollectRewardBydepositIdMessage,
  makeLaunchpadCollectEmissionRewardMessages,
  makeLaunchpadCollectProtocolFeeRewardMessages,
  makeMintAndDistributeGnsMessages,
} from "@repositories/launchpad/launchpad.message";
import { makeClaimAllMessageWithApprovesByIds } from "@repositories/position/position.message";
import { TransactionService } from "@services/transaction";
import { documentToDefaultTx, SignerPublicKey, withGasFee } from "@utils/transaction-utils";
import { Document } from "src/types/transaction-messages.types";

const CLAIM_MEMO = "Executed through gnoswap.io";
const PRICE_BUFFER = 1.2;
const SIGNATURE_LENGTH = 64;

export type PortfolioClaimErrorKind = "wallet" | "rpc" | "simulation" | "insufficient" | "rejected" | "confirmation";

export class PortfolioClaimError extends Error {
  constructor(public readonly kind: PortfolioClaimErrorKind, message: string) {
    super(message);
    this.name = "PortfolioClaimError";
  }
}

interface ClaimGroup {
  messages: TransactionMessage[];
  mint: boolean;
}

export interface PreparedPortfolioClaim {
  messages: TransactionMessage[];
  document: Document;
  gasWanted: string;
  /** Fee in ugnot, as expected by the wallet clients. */
  gasFee: string;
}

export type PortfolioClaimPreflight = { status: "ready"; claim: PreparedPortfolioClaim } | { status: "limit" };

function required(value: string | undefined, target: PortfolioRewardClaimTarget, field: string): string {
  if (!value) throw new PortfolioClaimError("simulation", `Claim target ${target.id} has no ${field}`);
  return value;
}

async function makeClaimGroup(
  target: PortfolioRewardClaimTarget,
  caller: string,
  provider: GnoProvider,
): Promise<ClaimGroup> {
  switch (target.type) {
    case "LP_FEE":
    case "LP_STAKING": {
      const id = required(target.positionId, target, "position ID");
      return {
        mint: false,
        messages: await makeClaimAllMessageWithApprovesByIds(
          {
            positionsWithSwapFee: target.type === "LP_FEE" ? [id] : [],
            positionsWithStakingReward: target.type === "LP_STAKING" ? [id] : [],
            swapFeeTokenPaths: [],
            hasGnotStakingReward: false,
            caller,
          },
          (token, owner, spender) => getGRC20Allowance(provider, token, owner, spender),
        ),
      };
    }
    case "GOV_PROTOCOL":
      return {
        mint: true,
        messages: makeCollectProtocolFeeRewardMessages({ tokenPaths: [required(target.tokenPath, target, "token path")], caller }),
      };
    case "GOV_EMISSION":
      return { mint: true, messages: makeCollectEmissionRewardMessages({ caller }) };
    case "LAUNCH_PROTOCOL":
      return {
        mint: true,
        messages: makeLaunchpadCollectProtocolFeeRewardMessages({
          tokenPaths: [required(target.tokenPath, target, "token path")],
          caller,
        }),
      };
    case "LAUNCH_EMISSION":
      return { mint: true, messages: makeLaunchpadCollectEmissionRewardMessages({ caller }) };
    case "LAUNCH_DEPOSIT":
      return {
        mint: false,
        messages: makeCollectRewardBydepositIdMessage({ depositID: required(target.depositId, target, "deposit ID"), caller }),
      };
    default:
      throw new PortfolioClaimError("simulation", "Unsupported claim target");
  }
}

function groupMessages(groups: ClaimGroup[], caller: string): TransactionMessage[] {
  return [
    ...(groups.some(group => group.mint) ? makeMintAndDistributeGnsMessages({ caller }) : []),
    ...groups.flatMap(group => group.messages),
  ];
}

async function buildPortfolioClaimGroups(
  targets: PortfolioRewardClaimTarget[],
  caller: string,
  provider: GnoProvider,
): Promise<ClaimGroup[]> {
  if (!targets.length) throw new PortfolioClaimError("simulation", "No rewards selected");
  const groups = await Promise.all(targets.map(target => makeClaimGroup(target, caller, provider)));
  const unique = new Map<string, ClaimGroup>();
  for (const group of groups) unique.set(JSON.stringify(group.messages), group);
  return [...unique.values()];
}

function signedSize(document: Document, publicKey: SignerPublicKey): number {
  const tx = documentToDefaultTx(document, publicKey);
  tx.signatures[0].signature = new Uint8Array(SIGNATURE_LENGTH);
  return Tx.encode(tx).finish().length;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isPortfolioClaimOutOfGas(error: unknown): boolean {
  return /(?:\/std\.OutOfGasError\b|\bout of gas\b)/i.test(errorText(error));
}

export function isInsufficientClaimBalance(message: string): boolean {
  return /insufficient[\s\w-]*(?:funds|coins|balance|fees?)|(?:funds|coins|balance|fees?)[\s\w-]*insufficient/i.test(message);
}

function simulationError(error: unknown): PortfolioClaimError {
  const message = errorText(error);
  const insufficient = isInsufficientClaimBalance(message);
  const kind = insufficient ? "insufficient" : message.startsWith("Failed to simulate the transaction:") ? "simulation" : "rpc";
  return new PortfolioClaimError(kind, message);
}

/**
 * Simulate the selected actions together, then the exact atomic transaction, without signing.
 * Consensus parameters come from the same provider as the simulation. They are
 * chain limits, not a promise that a wallet or node has no stricter limits.
 */
export async function preparePortfolioClaim({
  targets,
  account,
  memo = CLAIM_MEMO,
  provider,
  transactionService,
  claimAll = false,
  adena = false,
}: {
  targets: PortfolioRewardClaimTarget[];
  account: AccountInfo;
  memo?: string;
  claimAll?: boolean;
  adena?: boolean;
  provider: GnoProvider;
  transactionService: TransactionService;
}): Promise<PortfolioClaimPreflight> {
  const publicKey = account.publicKey?.["@type"] && account.publicKey.value
    ? { typeUrl: account.publicKey["@type"], value: account.publicKey.value }
    : undefined;
  if (!publicKey || !/PubKey(?:Secp256k1|Ed25519)$/.test(publicKey.typeUrl)) {
    throw new PortfolioClaimError("wallet", "The wallet did not provide a supported public key for transaction sizing");
  }

  const groups = await buildPortfolioClaimGroups(targets, account.address, provider);
  let limits: BlockParams;
  let gasPrice: BigNumber;
  try {
    const [params, price] = await Promise.all([provider.getCurrentConsensusParams(), provider.getGasPriceExact()]);
    limits = params.block;
    gasPrice = BigNumber(price);
  } catch (error) {
    throw new PortfolioClaimError("rpc", errorText(error));
  }
  if (!Number.isSafeInteger(limits.maxTxBytes) || limits.maxTxBytes <= 0 ||
      !Number.isSafeInteger(limits.maxDataBytes) || limits.maxDataBytes <= 0 ||
      !Number.isSafeInteger(limits.maxGas) || (limits.maxGas <= 0 && limits.maxGas !== -1) ||
      !gasPrice.isFinite() || !gasPrice.isGreaterThan(0)) {
    throw new PortfolioClaimError("rpc", "Unable to read the active chain transaction limits or gas price");
  }

  const maxBytes = Math.min(limits.maxTxBytes, limits.maxDataBytes);
  const maxGas = limits.maxGas > 0 ? limits.maxGas : undefined;
  // Adena re-simulates approval requests with a fixed 2B ceiling, independent of the offered gas.
  const simulationGas = claimAll && adena
    ? Math.min(maxGas ?? Infinity, 2_000_000_000)
    : maxGas ?? DEFAULT_GAS_WANTED;
  const transactionAccount = {
    address: account.address,
    accountNumber: account.accountNumber,
    sequence: account.sequence,
  };

  const simulate = async (document: Document, gasWanted: number | string, gasFee: string) => {
    const priced = withGasFee(document, gasWanted, gasFee);
    if (signedSize(priced, publicKey) > maxBytes) return { status: "limit" as const };
    try {
      const result = await provider.simulateTx(documentToDefaultTx(priced, publicKey));
      const gasUsed = BigNumber(result.gasUsed);
      if (!gasUsed.isInteger() || !gasUsed.isGreaterThan(0)) {
        throw new PortfolioClaimError("rpc", "The node returned an invalid simulation result");
      }
      return { status: "ready" as const, gasUsed };
    } catch (error) {
      if (/^Failed to simulate the transaction: \/std\.OutOfGasError$/.test(errorText(error)) &&
          (claimAll || (maxGas !== undefined && BigNumber(gasWanted).isEqualTo(maxGas)))) {
        return { status: "limit" as const };
      }
      if (error instanceof PortfolioClaimError) throw error;
      throw simulationError(error);
    }
  };

  const messages = groupMessages(groups, account.address);
  const document = {
    ...(await transactionService.createDocument({ messages, memo, account: transactionAccount })),
    chain_id: account.chainId,
  };
  const estimate = await simulate(document, simulationGas, "1");
  if (estimate.status === "limit") return estimate;
  if (maxGas !== undefined && estimate.gasUsed.isGreaterThan(maxGas)) return { status: "limit" };

  const gasWanted = BigNumber.minimum(
    estimate.gasUsed.multipliedBy(GAS_WANTED_BUFFER_SAFE_MARGIN).integerValue(BigNumber.ROUND_CEIL),
    maxGas ?? Number.MAX_SAFE_INTEGER,
  ).toFixed(0);
  const fee = BigNumber(gasWanted).multipliedBy(gasPrice).multipliedBy(PRICE_BUFFER).integerValue(BigNumber.ROUND_CEIL);
  if (!fee.isGreaterThan(0) || fee.isGreaterThan(Number.MAX_SAFE_INTEGER)) {
    throw new PortfolioClaimError("rpc", "The node returned an invalid transaction fee");
  }
  const gasFee = fee.toFixed(0);

  // The actual offered fee and gas ceiling can themselves fail the ante handler
  // (for example, insufficient balance); check them before opening a wallet.
  const finalSimulation = await simulate(document, gasWanted, gasFee);
  if (finalSimulation.status === "limit") return finalSimulation;
  return { status: "ready", claim: { messages, document, gasWanted, gasFee } };
}
