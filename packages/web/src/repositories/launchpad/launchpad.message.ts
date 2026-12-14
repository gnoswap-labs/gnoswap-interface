import { TransactionMessage } from "@common/clients/wallet-client/protocols";
import {
  makeTransactionMessage,
  makeTransactionMessagesWithApproves,
  TokenApproveMessageInfo,
} from "@common/clients/wallet-client/transaction-messages";
import {
  GNS_TOKEN_PATH,
  PACKAGE_EMISSION_PATH,
  PACKAGE_LAUNCHPAD_ADDRESS,
  PACKAGE_LAUNCHPAD_PATH,
} from "@constants/environment.constant";
import { TokenModel } from "@models/token/token-model";

enum TransactionMessageFunctionType {
  DepositGns = "DepositGns",
  CollectRewardByDepositId = "CollectRewardByDepositId",
  CollectDepositGns = "CollectDepositGns",
  CollectProtocolFee = "CollectProtocolFee",
  CollectEmissionReward = "CollectEmissionReward",
  CollectProtocolFeeReward = "CollectProtocolFeeReward",
  MintAndDistributeGns = "MintAndDistributeGns",
}

export function makeDepositGNSMessageWithApproves(
  {
    poolId,
    gnsToken,
    gnsTokenAmount,
    caller,
    referrerAddress,
  }: {
    poolId: string;
    gnsToken: TokenModel;
    gnsTokenAmount: bigint;
    caller: string;
    referrerAddress: string | null;
  },
  fetchAllowance: (tokenKey: string, owner: string, spender: string) => Promise<bigint | null>,
): Promise<TransactionMessage[]> {
  const depositGNSMessage = makeTransactionMessage({
    packagePath: PACKAGE_LAUNCHPAD_PATH,
    send: "",
    func: TransactionMessageFunctionType.DepositGns,
    args: [poolId, gnsTokenAmount.toString(), referrerAddress || ""], // Referral address
    caller,
  });

  const approveMessageInfos: TokenApproveMessageInfo[] = [
    {
      tokenPath: GNS_TOKEN_PATH,
      pkgPath: gnsToken.pkgPath,
      routes: gnsToken.routes,
      targetAddress: PACKAGE_LAUNCHPAD_ADDRESS,
      amount: gnsTokenAmount,
      caller,
    },
  ];

  return makeTransactionMessagesWithApproves([depositGNSMessage], approveMessageInfos, fetchAllowance);
}

export function makeCollectRewardByDepositIdsMessage({
  depositIDs,
  caller,
}: {
  depositIDs: string[];
  caller: string;
}): TransactionMessage[] {
  if (!depositIDs || depositIDs.length === 0) return [];

  return depositIDs.map(depositID =>
    makeTransactionMessage({
      packagePath: PACKAGE_LAUNCHPAD_PATH,
      send: "",
      func: TransactionMessageFunctionType.CollectRewardByDepositId,
      args: [depositID],
      caller,
    }),
  );
}

export function makeCollectRewardBydepositIdMessage({
  depositID,
  caller,
}: {
  depositID: string;
  caller: string;
}): TransactionMessage[] {
  const collectRewardBydepositIDMessage = makeTransactionMessage({
    packagePath: PACKAGE_LAUNCHPAD_PATH,
    send: "",
    func: TransactionMessageFunctionType.CollectRewardByDepositId,
    args: [depositID],
    caller,
  });

  return [collectRewardBydepositIDMessage];
}

export function makeCollectRewardWithDepositByDepositIdsMessage({
  depositIDs,
  caller,
}: {
  depositIDs: string[];
  caller: string;
}): TransactionMessage[] {
  if (!depositIDs || depositIDs.length === 0) return [];

  return depositIDs.flatMap(depositID => [
    makeTransactionMessage({
      packagePath: PACKAGE_LAUNCHPAD_PATH,
      send: "",
      func: TransactionMessageFunctionType.CollectRewardByDepositId,
      args: [depositID],
      caller,
    }),
    makeTransactionMessage({
      packagePath: PACKAGE_LAUNCHPAD_PATH,
      send: "",
      func: TransactionMessageFunctionType.CollectDepositGns,
      args: [depositID],
      caller,
    }),
  ]);
}

export function makeCollectRewardWithDepositBydepositIDMessage({
  depositID,
  caller,
}: {
  depositID: string;
  caller: string;
}): TransactionMessage[] {
  const collectRewardBydepositIDMessage = makeTransactionMessage({
    packagePath: PACKAGE_LAUNCHPAD_PATH,
    send: "",
    func: TransactionMessageFunctionType.CollectRewardByDepositId,
    args: [depositID],
    caller,
  });
  const collectDepositGnsMessage = makeTransactionMessage({
    packagePath: PACKAGE_LAUNCHPAD_PATH,
    send: "",
    func: TransactionMessageFunctionType.CollectDepositGns,
    args: [depositID],
    caller,
  });

  return [collectRewardBydepositIDMessage, collectDepositGnsMessage];
}

export function makeCollectProtocolFeeMessage({ caller }: { caller: string }): TransactionMessage[] {
  const collectProtocolFeeMessage = makeTransactionMessage({
    packagePath: PACKAGE_LAUNCHPAD_PATH,
    send: "",
    func: TransactionMessageFunctionType.CollectProtocolFee,
    args: [],
    caller,
  });

  return [collectProtocolFeeMessage];
}

export function makeLaunchpadCollectProtocolFeeRewardMessages({
  tokenPaths,
  caller,
}: {
  tokenPaths: string[];
  caller: string;
}): TransactionMessage[] {
  return tokenPaths.map(tokenPath =>
    makeTransactionMessage({
      packagePath: PACKAGE_LAUNCHPAD_PATH,
      send: "",
      func: TransactionMessageFunctionType.CollectProtocolFeeReward,
      args: [tokenPath],
      caller,
    }),
  );
}

export function makeLaunchpadCollectEmissionRewardMessages({ caller }: { caller: string }): TransactionMessage[] {
  return [
    makeTransactionMessage({
      packagePath: PACKAGE_LAUNCHPAD_PATH,
      send: "",
      func: TransactionMessageFunctionType.CollectEmissionReward,
      args: [],
      caller,
    }),
  ];
}

export function makeMintAndDistributeGnsMessages({ caller }: { caller: string }): TransactionMessage[] {
  return [
    makeTransactionMessage({
      packagePath: PACKAGE_EMISSION_PATH,
      send: "",
      func: TransactionMessageFunctionType.MintAndDistributeGns,
      args: [],
      caller,
    }),
  ];
}
