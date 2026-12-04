import { WalletClient } from "@common/clients/wallet-client";

import { PoolRepositoryImpl } from "./pool-repository-impl";

jest.mock("@constants/environment.constant", () => ({
  ...jest.requireActual("@constants/environment.constant"),
  PACKAGE_STAKER_PATH: "staker_path",
}));

const PROVIDER = "g1provider";
const request = { poolPath: "gno.land/r/demo/foo:gno.land/r/demo/bar:3000", incentiveID: "7" };

const walletResponse = (code: number, type: string, hash: string) => ({
  code,
  status: code === 0 ? "success" : "failure",
  type,
  message: "",
  data: { hash, height: hash ? "100" : "", data: null },
});
const accepted = walletResponse(0, "TRANSACTION_SUCCESS", "acceptedTx");
const rejected = walletResponse(4000, "TRANSACTION_REJECTED", "");
const failed = walletResponse(4001, "TRANSACTION_FAILED", "failedTx");

const sendTransaction = jest.fn();
const walletClient = {
  getAddress: jest.fn().mockResolvedValue(PROVIDER),
  getWalletType: jest.fn().mockReturnValue("ADENA"),
  addEstablishedSite: jest.fn().mockResolvedValue({ code: 0, status: "success", type: "", message: "", data: {} }),
  sendTransaction,
} as unknown as WalletClient;
const repository = new PoolRepositoryImpl(null, {} as never, walletClient);

describe("PoolRepositoryImpl external incentive recovery", () => {
  beforeEach(() => {
    sendTransaction.mockReset();
  });

  it.each([
    ["removeExternalIncentive", ["EndExternalIncentive", "CollectExternalIncentivePenalty"]],
    ["collectExternalIncentivePenalty", ["CollectExternalIncentivePenalty"]],
  ] as const)("%s sends %j for the incentive", async (method, functions) => {
    sendTransaction.mockResolvedValue(accepted);

    await repository[method](request);

    expect(sendTransaction).toHaveBeenCalledTimes(1);
    expect(sendTransaction.mock.calls[0][0].messages).toEqual(
      functions.map(func =>
        expect.objectContaining({
          caller: PROVIDER,
          pkg_path: "staker_path",
          func,
          args: [request.poolPath, request.incentiveID, PROVIDER],
        }),
      ),
    );
  });

  it.each(["removeExternalIncentive", "collectExternalIncentivePenalty"] as const)(
    "%s returns the wallet's answer as it is, so a rejection can be told from a failure",
    async method => {
      for (const response of [accepted, rejected, failed]) {
        sendTransaction.mockResolvedValueOnce(response);

        await expect(repository[method](request)).resolves.toEqual(response);
      }
    },
  );
});
