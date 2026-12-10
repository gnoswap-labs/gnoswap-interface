import { NetworkClient } from "@common/clients/network-client";
import { CommonError } from "@common/errors";
import {
  PORTFOLIO_REWARD_CLAIM_TARGET_TYPES,
  PORTFOLIO_REWARD_SECTION_TYPES,
  PORTFOLIO_REWARD_USD_COVERAGES,
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
  PortfolioRewardSectionType,
  PortfolioRewardsModel,
  PortfolioRewardTokenModel,
} from "@models/portfolio/portfolio-rewards-model";

import { PortfolioRepository } from "./portfolio-repository";

const USD_PATTERN = /^\d+(?:\.\d+)?$/;
const RAW_AMOUNT_PATTERN = /^\d+$/;
const OPTIONAL_TARGET_FIELDS = ["positionId", "depositId", "projectId", "tokenPath"] as const;
const REWARD_PATHS: Record<PortfolioRewardSectionType, string> = {
  SWAP_FEES: "/positions/rewards/fees",
  POSITION_STAKING_REWARDS: "/positions/rewards/staking",
  GNS_DELEGATION_REWARDS: "/governance/delegations/rewards",
  LAUNCHPAD_REWARDS: "/launchpad/rewards",
};
const SECTION_TARGET_TYPES: Record<PortfolioRewardSectionType, readonly string[]> = {
  SWAP_FEES: ["LP_FEE"],
  POSITION_STAKING_REWARDS: ["LP_STAKING"],
  GNS_DELEGATION_REWARDS: ["GOV_PROTOCOL", "GOV_EMISSION", "LAUNCH_PROTOCOL", "LAUNCH_EMISSION"],
  LAUNCHPAD_REWARDS: ["LAUNCH_DEPOSIT"],
};

type JsonObject = Record<string, unknown>;

function fail(reason: string): never {
  throw new Error(`Invalid portfolio rewards response: ${reason}`);
}

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

// A NONE value is unknown, never zero; every other coverage carries an exact decimal.
function parseUsd(value: JsonObject, name: string): Pick<PortfolioRewardTokenModel, "usdValue" | "usdCoverage"> {
  const { usdValue, usdCoverage } = value;
  if (!isOneOf(PORTFOLIO_REWARD_USD_COVERAGES, usdCoverage)) fail(`${name} has an unknown USD coverage`);
  if (usdCoverage === "NONE") {
    if (usdValue !== null) fail(`${name} has a USD value without coverage`);
    return { usdValue: null, usdCoverage };
  }
  if (typeof usdValue !== "string" || !USD_PATTERN.test(usdValue)) fail(`${name} has an invalid USD value`);
  return { usdValue, usdCoverage };
}

function parseToken(value: unknown, targetIds: ReadonlySet<string>, referencedTargets?: Set<string>): PortfolioRewardTokenModel {
  if (!isObject(value)) fail("a token row is not an object");
  const { tokenPath, amount, decimals, claimTargetIds = [] } = value;
  if (typeof tokenPath !== "string" || tokenPath === "") fail("a token row has no token path");
  if (typeof amount !== "string" || !RAW_AMOUNT_PATTERN.test(amount)) fail(`${tokenPath} has an invalid amount`);
  if (typeof decimals !== "number" || !Number.isSafeInteger(decimals) || decimals < 0) {
    fail(`${tokenPath} has invalid decimals`);
  }
  if (!Array.isArray(claimTargetIds)) fail(`${tokenPath} has invalid claim targets`);
  const positive = /[1-9]/.test(amount);
  if (referencedTargets && positive && claimTargetIds.length === 0) fail(`${tokenPath} has no claim targets`);
  const ids: string[] = [];
  for (const id of claimTargetIds) {
    if (typeof id !== "string" || !targetIds.has(id)) fail(`${tokenPath} references an unknown claim target`);
    if (referencedTargets && positive) referencedTargets.add(id);
    ids.push(id);
  }
  return { tokenPath, amount, decimals, ...parseUsd(value, tokenPath), claimTargetIds: ids };
}

function parseSection(value: unknown, targetIds: ReadonlySet<string>, referencedTargets?: Set<string>): PortfolioRewardSectionModel {
  if (!isObject(value)) fail("a reward section is not an object");
  const { section, tokens } = value;
  if (!isOneOf(PORTFOLIO_REWARD_SECTION_TYPES, section)) fail("unknown reward section");
  if (!Array.isArray(tokens)) fail(`${section} has no token rows`);
  return { section, ...parseUsd(value, section), tokens: tokens.map(token => parseToken(token, targetIds, referencedTargets)) };
}

function parseBucket(
  value: unknown,
  name: string,
  expectedSection: PortfolioRewardSectionType,
  targetIds: ReadonlySet<string>,
  referencedTargets?: Set<string>,
): PortfolioRewardBucketModel {
  if (!isObject(value) || !Array.isArray(value.sections)) fail(`${name} has no sections`);
  const sections = value.sections.map(section => parseSection(section, targetIds, referencedTargets));
  if (sections.length !== 1 || sections[0].section !== expectedSection) {
    fail(`${name} must contain exactly the ${expectedSection} section`);
  }
  return { ...parseUsd(value, name), sections };
}

function parseTarget(value: unknown): PortfolioRewardClaimTarget {
  if (!isObject(value)) fail("a claim target is not an object");
  const { id, type } = value;
  if (typeof id !== "string" || id === "") fail("a claim target has no ID");
  if (!isOneOf(PORTFOLIO_REWARD_CLAIM_TARGET_TYPES, type)) fail(`${id} has an unknown type`);
  const target: { id: string; positionId?: string; depositId?: string; projectId?: string; tokenPath?: string } = { id };
  for (const field of OPTIONAL_TARGET_FIELDS) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    if (typeof fieldValue !== "string" || fieldValue.trim() === "") fail(`${id} has an invalid ${field}`);
    target[field] = fieldValue;
  }
  let tokenAmounts: { tokenPath: string; amount: string }[] | undefined;
  if (value.tokenAmounts !== undefined) {
    if (!Array.isArray(value.tokenAmounts)) fail(`${id} has invalid token amounts`);
    tokenAmounts = value.tokenAmounts.map(row => {
      if (!isObject(row) || typeof row.tokenPath !== "string" || row.tokenPath === "" ||
          typeof row.amount !== "string" || !RAW_AMOUNT_PATTERN.test(row.amount)) {
        fail(`${id} has an invalid token amount`);
      }
      return { tokenPath: row.tokenPath, amount: row.amount };
    });
  }
  if (type === "LP_FEE" || type === "LP_STAKING") {
    if (!target.positionId) fail(`${id} has no position ID`);
    if (!tokenAmounts?.length) fail(`${id} has no token amounts`);
    return { ...target, type, positionId: target.positionId, tokenAmounts };
  }
  if (type === "LAUNCH_DEPOSIT" && (!target.projectId || !target.depositId)) fail(`${id} has no deposit`);
  if ((type === "GOV_PROTOCOL" || type === "LAUNCH_PROTOCOL") && !target.tokenPath) fail(`${id} has no token path`);
  return { ...target, type, ...(tokenAmounts === undefined ? {} : { tokenAmounts }) };
}

function parsePortfolioRewards(value: unknown, section: PortfolioRewardSectionType): PortfolioRewardsModel {
  if (!isObject(value) || !Array.isArray(value.claimTargets)) fail("missing claim targets");
  const claimTargets = value.claimTargets.map(parseTarget);
  if (claimTargets.some(target => !SECTION_TARGET_TYPES[section].includes(target.type))) {
    fail(`${section} has a claim target from another section`);
  }
  const targetIds = new Set(claimTargets.map(target => target.id));
  if (targetIds.size !== claimTargets.length) fail("duplicate claim target IDs");
  const referencedTargets = new Set<string>();
  const claimable = parseBucket(value.claimable, "claimable", section, targetIds, referencedTargets);
  if (referencedTargets.size !== targetIds.size) fail("an unreferenced claim target");
  return {
    claimable,
    // Claimed history is read-only; a claim target there would be a contract violation.
    claimed: parseBucket(value.claimed, "claimed", section, new Set()),
    claimTargets,
  };
}

export class PortfolioRepositoryImpl implements PortfolioRepository {
  private networkClient: NetworkClient | null;

  constructor(networkClient: NetworkClient | null) {
    this.networkClient = networkClient;
  }

  getRewardsBySection = async (
    address: string,
    section: PortfolioRewardSectionType,
    poolPath?: string,
  ): Promise<PortfolioRewardsModel> => {
    if (!this.networkClient) {
      throw new CommonError("FAILED_INITIALIZE_PROVIDER");
    }

    const isPositionSection = section === "SWAP_FEES" || section === "POSITION_STAKING_REWARDS";
    const poolQuery = isPositionSection && poolPath ? `&poolPath=${encodeURIComponent(poolPath)}` : "";
    const response = await this.networkClient.get<{ data: unknown }>({
      url: `${REWARD_PATHS[section]}?address=${encodeURIComponent(address)}${poolQuery}`,
    });
    return parsePortfolioRewards(response?.data?.data, section);
  };
}
