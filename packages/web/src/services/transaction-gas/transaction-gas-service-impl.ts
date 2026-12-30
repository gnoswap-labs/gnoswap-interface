import BigNumber from "bignumber.js";

import { GnoProvider, SimulateTxResult } from "@common/clients/gno-provider/gno-provider";
import { Tx } from "@gnolang/tm2-js-client";

import { TransactionMessage } from "@common/clients/wallet-client/protocols";

import { WalletClient } from "@common/clients/wallet-client";
import { CommonError } from "@common/errors";
import { DEFAULT_GAS_WANTED } from "@common/values";
import { TransactionService } from "@services/transaction";
import { CreateTransactionDocumentParameters } from "@services/transaction/request";
import { documentToDefaultTx, SignerPublicKey, withGasFee } from "@utils/transaction-utils";
import {
  bisectToward,
  cappedSpendable,
  describeWithheld,
  gasFeeFloor,
  MINIMUM_GAS_PRICE,
  NARROW_ATTEMPTS,
  OFFERED_GAS_FEE,
  planProbes,
  priceReserve,
  ProbeStep,
  spendableUnder,
} from "./native-amount-reserve";
import {
  MaxNativeAmount,
  MaxNativeAmountRequest,
  NativeAmountReserve,
  TransactionFeeEstimate,
  TransactionGasService,
} from "./transaction-gas-service";

type TransactionAccount = NonNullable<CreateTransactionDocumentParameters["account"]>;

/** What one estimate needs throughout, resolved once up front. */
interface EstimateContext {
  balance: BigNumber;
  makeMessages: MaxNativeAmountRequest["makeMessages"];
  gasWanted: string;
  gasPrice: string;
  feeFloor: string;
  account?: TransactionAccount;
  publicKey?: SignerPublicKey;
}

interface Measurement {
  amount: string;
  simulation: SimulateTxResult;
}

export class TransactionGasServiceImpl implements TransactionGasService {
  private rpcProvider: GnoProvider | null;
  private walletClient: WalletClient | null;
  private transactionService: TransactionService | null;

  constructor(
    rpcProvider: GnoProvider | null,
    walletClient: WalletClient | null,
    transactionService: TransactionService | null = null,
  ) {
    this.rpcProvider = rpcProvider;
    this.walletClient = walletClient;
    this.transactionService = transactionService;
  }

  public async getGasPrices(): Promise<number | null> {
    if (!this.rpcProvider) return null;

    const gasPrice = await this.rpcProvider.getGasPricePerUnit();
    if (!gasPrice) return null;

    return gasPrice;
  }

  public async estimateGas(tx: Tx): Promise<string> {
    if (!this.rpcProvider) {
      throw new CommonError("FAILED_INITIALIZE_GNO_PROVIDER");
    }

    return (await this.rpcProvider.estimateGas(tx)).toString();
  }

  /** Runs the process laid out in `native-amount-reserve.ts`. */
  public async estimateMaxNativeAmount(request: MaxNativeAmountRequest): Promise<MaxNativeAmount> {
    const { balance, makeMessages, gasWanted = String(DEFAULT_GAS_WANTED) } = request;
    const offeredGasFee = request.gasFee ?? OFFERED_GAS_FEE;

    if (!this.rpcProvider) {
      throw new CommonError("FAILED_INITIALIZE_GNO_PROVIDER");
    }
    if (!this.transactionService) {
      throw new Error("Cannot estimate maximum native amount without a transaction service");
    }

    const gasPrice = await this.rpcProvider.getGasPriceExact();
    const context: EstimateContext = {
      balance: BigNumber(balance),
      makeMessages,
      gasWanted,
      gasPrice: gasPrice === "0" ? String(MINIMUM_GAS_PRICE) : gasPrice,
      feeFloor: gasFeeFloor(balance, offeredGasFee),
      // Resolved once so the simulations below don't each ask the wallet.
      ...(await this.getSigner()),
    };

    // 1-2. Measure at the first planned amount the balance can carry.
    const plan = planProbes(balance, offeredGasFee, gasWanted, context.gasPrice);
    const measured = await this.measure(context, plan);
    if (!measured) {
      // No positive integer probe can be formed from this balance.
      return {
        amount: "0",
        reserve: { gasFee: offeredGasFee, storageDeposit: "0", buffer: "0", total: offeredGasFee },
        simulated: false,
      };
    }

    // 3-4. Price the reserve, then climb toward the ceiling from there.
    const narrowed = await this.narrow(context, measured);

    // 5. Respect both the amount a simulation accepted and the priced reserve.
    const amount = BigNumber.maximum(cappedSpendable(context.balance, narrowed.amount, narrowed.reserve), 0).toFixed(0);

    // 6. Report what is really held back.
    return {
      amount,
      reserve: describeWithheld(context.balance, amount, narrowed.reserve),
      simulated: true,
    };
  }

  public async estimateTransactionFee(messages: TransactionMessage[]): Promise<TransactionFeeEstimate | null> {
    if (!this.rpcProvider || !this.transactionService || messages.length === 0) return null;

    try {
      const [gasPrice, signer] = await Promise.all([this.rpcProvider.getGasPriceExact(), this.getSigner()]);
      const document = await this.transactionService.createDocument({ messages, memo: "", account: signer.account });
      const { gasUsed, storageDeposit } = await this.rpcProvider.simulateTxCost(
        documentToDefaultTx(withGasFee(document, DEFAULT_GAS_WANTED, OFFERED_GAS_FEE), signer.publicKey),
      );

      const gasFee = BigNumber(gasUsed)
        .multipliedBy(gasPrice === "0" ? MINIMUM_GAS_PRICE : gasPrice)
        .toFixed(0, BigNumber.ROUND_CEIL);
      const deposit = BigNumber(storageDeposit).toFixed(0, BigNumber.ROUND_CEIL);

      return {
        gasUsed,
        gasFee,
        storageDeposit: deposit,
        total: BigNumber(gasFee).plus(deposit).toFixed(0),
      };
    } catch {
      return null;
    }
  }

  /**
   * Steps 1-2. The first planned amount that simulates, with what it measured.
   * A step the balance cannot carry after all is skipped for the next one.
   */
  private async measure(context: EstimateContext, plan: ProbeStep[]): Promise<Measurement | null> {
    let lastFailure: unknown;
    let failed = false;

    for (const step of plan) {
      try {
        return { amount: step.amount, simulation: await this.simulate(context, step.amount, step.gasFee) };
      } catch (error) {
        lastFailure = error;
        failed = true;
      }
    }

    if (failed) throw lastFailure;
    return null;
  }

  /**
   * Steps 3-4. Climbs from the measured amount toward the ceiling the reserve
   * allows, re-pricing on each amount that simulates and bisecting back on each
   * that does not. The amount returned is always one a simulation accepted.
   */
  private async narrow(
    context: EstimateContext,
    measured: Measurement,
  ): Promise<{ amount: string; reserve: NativeAmountReserve }> {
    let accepted = measured.amount;
    let reserve = priceReserve(measured.simulation, context.gasPrice, context.feeFloor);
    let candidate = spendableUnder(context.balance, reserve);

    for (let attempt = 0; attempt < NARROW_ATTEMPTS; attempt += 1) {
      if (BigNumber(candidate).isLessThanOrEqualTo(accepted)) break;

      try {
        const simulation = await this.simulate(context, candidate, reserve.gasFee);

        reserve = priceReserve(simulation, context.gasPrice, context.feeFloor);
        accepted = candidate;
        candidate = spendableUnder(context.balance, reserve);
      } catch {
        candidate = bisectToward(accepted, candidate);
      }
    }

    return { amount: accepted, reserve };
  }

  /** Dry-runs the action's own messages for one amount. */
  private async simulate(context: EstimateContext, amount: string, gasFee: string): Promise<SimulateTxResult> {
    if (!this.rpcProvider) {
      throw new CommonError("FAILED_INITIALIZE_GNO_PROVIDER");
    }
    if (!this.transactionService) {
      throw new Error("Cannot estimate maximum native amount without a transaction service");
    }

    const messages = await context.makeMessages(amount);
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new Error("Cannot estimate maximum native amount because the action produced no messages");
    }

    const document = await this.transactionService.createDocument({
      messages,
      memo: "",
      account: context.account,
    });

    return this.rpcProvider.simulateTxCost(
      documentToDefaultTx(withGasFee(document, context.gasWanted, gasFee), context.publicKey),
    );
  }

  /**
   * The signer, as the wallet knows it. The key matters for an account that has
   * never signed: the chain has not stored one, and the ante handler refuses a
   * simulation that cannot name it.
   */
  private async getSigner(): Promise<{ account?: TransactionAccount; publicKey?: SignerPublicKey }> {
    try {
      const account = await this.walletClient?.getAccount();
      const { address, accountNumber, sequence, publicKey } = account?.data ?? {};
      if (!address) return {};

      return {
        account: { address, accountNumber: accountNumber ?? "0", sequence: sequence ?? "0" },
        publicKey: publicKey?.["@type"] ? { typeUrl: publicKey["@type"], value: publicKey.value } : undefined,
      };
    } catch {
      return {};
    }
  }
}
