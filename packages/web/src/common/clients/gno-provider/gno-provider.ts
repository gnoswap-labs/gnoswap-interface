import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { adaptAbciQueryResponse, extractSimulateFromResponse, parseABCI, Tx } from "@gnolang/tm2-js-client";
import { Tm2Client } from "@gnolang/tm2-rpc";

import BigNumber from "bignumber.js";
import { toIntegerString } from "@utils/integer-utils";
import { GasToken } from "@common/values/token-constant";

import { FallbackRpcClient, RPC_REQUEST_TIMEOUT_MS } from "./fallback-rpc-client";
import { sumStorageDeposit } from "./methods/storage-deposit-event";
import { RpcEndpointSelector } from "./rpc-endpoint-selector";

const MIN_CONNECT_TIMEOUT_MS = 15_000;
const GasPriceNumber = BigNumber.clone({ DECIMAL_PLACES: 40, ROUNDING_MODE: BigNumber.ROUND_DOWN });

export interface SimulateTxResult {
  /** Gas the transaction actually burned. */
  gasUsed: string;
  /** Storage deposit, in ugnot, the transaction would lock. */
  storageDeposit: string;
}

export interface GnoProviderOptions {
  /** Optional second endpoint used once the primary one stops answering. */
  fallbackRpcUrl?: string;
  /** Bounds a single attempt against one endpoint, after which the next one is tried. */
  requestTimeoutMs?: number;
  /**
   * Bounds {@link GnoProvider.create} as a whole, across every endpoint.
   * Defaults to a budget wide enough for every endpoint to use its full
   * request timeout, so the fallback is never cut short by the primary's.
   */
  connectTimeoutMs?: number;
}

export class GnoProvider extends GnoJSONRPCProvider {
  private readonly baseURL: string;
  private readonly connectTimeoutMs: number;

  private constructor(tm2Client: Tm2Client, baseURL: string, connectTimeoutMs: number) {
    super(tm2Client);
    this.baseURL = baseURL;
    this.connectTimeoutMs = connectTimeoutMs;
  }

  /**
   * Creates a provider backed by failover RPC transport without blocking on a
   * `status` round trip. Call {@link verifyConnection} in the background to
   * detect unreachable endpoints and warm up failover.
   */
  public static async create(baseURL: string, options: GnoProviderOptions = {}): Promise<GnoProvider> {
    const { fallbackRpcUrl, requestTimeoutMs = RPC_REQUEST_TIMEOUT_MS } = options;

    const endpoints = new RpcEndpointSelector(baseURL, fallbackRpcUrl);
    const connectTimeoutMs =
      options.connectTimeoutMs ?? Math.max(MIN_CONNECT_TIMEOUT_MS, requestTimeoutMs * endpoints.count);
    const tm2Client = await Tm2Client.create(new FallbackRpcClient(endpoints, requestTimeoutMs));

    return new GnoProvider(tm2Client, baseURL, connectTimeoutMs);
  }

  /**
   * Runs a bounded `status` health check through the failover client so dead
   * primary endpoints rotate early and unreachable nodes surface a failure.
   */
  public async verifyConnection(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Timed out connecting to the RPC node at ${this.baseURL}`)),
        this.connectTimeoutMs,
      );
    });

    try {
      await Promise.race([this.client.status(), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The block and transaction limits active on this provider's chain. */
  public async getCurrentConsensusParams() {
    return (await this.client.consensusParams()).consensusParams;
  }

  /** Returns a bank balance without the SDK's conversion through a JS number. */
  public async getBalanceRaw(address: string, denomination: string, height = 0): Promise<string> {
    const response = adaptAbciQueryResponse(
      await this.client.abciQuery({
        path: `bank/balances/${address}`,
        data: new Uint8Array(),
        height,
        prove: false,
      }),
    );
    const data = response.response.ResponseBase.Data;
    if (!data) return "0";

    const coins = Buffer.from(data, "base64").toString().replace(/"/g, "").split(",");
    for (const coin of coins) {
      const match = /^(\d+)(.+)$/.exec(coin);
      if (match && match[2] === denomination) return BigInt(match[1]).toString();
    }
    return "0";
  }

  /**
   * Returns the gas the tx uses when simulated.
   *
   * The upstream estimator double-encodes the transaction for this RPC transport.
   * Use the raw-byte simulation path, which also reports storage deposits.
   */
  public async estimateGas(tx: Tx): Promise<bigint> {
    const { gasUsed } = await this.simulateTx(tx);

    return BigInt(gasUsed);
  }

  public async getGasPricePerUnit(height?: number | undefined): Promise<number> {
    return Number(await this.getGasPriceExact(height));
  }

  /** Gas price in ugnot per unit, computed from the node's exact integer fields. */
  public async getGasPriceExact(height?: number): Promise<string> {
    const rpcResponse = await this.client
      .abciQuery({
        path: "auth/gasprice",
        data: new Uint8Array(),
        height: height ?? 0,
        prove: false,
      })
      .catch(() => null);

    const abciData = rpcResponse ? adaptAbciQueryResponse(rpcResponse).response.ResponseBase.Data : null;
    // Make sure the response is initialized
    if (!abciData) {
      return "0";
    }

    const gasPrice = parseABCI<{
      gas: string | number;
      price: string;
    }>(abciData);

    const gas = toIntegerString(gasPrice.gas, "gas price denominator");
    const priceAmount = /^(\d+)(.+)$/.exec(gasPrice.price);
    if (gas === "0" || !priceAmount || priceAmount[2] !== GasToken.denom) {
      return "0";
    }

    return GasPriceNumber(priceAmount[1]).dividedBy(gas).toFixed();
  }

  /**
   * Dry-runs the transaction and reports both costs it would incur.
   *
   * The gas alone is what {@link estimateGas} answers with; this keeps the
   * emitted events as well, so the storage deposit is visible too. The node
   * runs the ante handler and the messages against a throwaway cache, so the
   * signer must be able to afford the offered fee, the sent coins, and the
   * deposit for the call to succeed.
   */
  public async simulateTx(tx: Tx): Promise<SimulateTxResult> {
    const result = extractSimulateFromResponse(
      adaptAbciQueryResponse(
        await this.client.abciQuery({
          // The encoded transaction goes in as raw bytes: the RPC layer
          // base64-encodes `data` on the way out, and the node rejects a
          // second layer of it with TxDecodeError.
          path: ".app/simulate",
          data: Tx.encode(tx).finish(),
          height: 0,
          prove: false,
        }),
      ),
    );

    const errorType = result.response_base?.error?.type_url;
    if (errorType) {
      throw new Error(`Failed to simulate the transaction: ${errorType}`);
    }

    return {
      gasUsed: result.gas_used.toString(),
      storageDeposit: sumStorageDeposit(result.response_base?.events).toString(),
    };
  }
}
