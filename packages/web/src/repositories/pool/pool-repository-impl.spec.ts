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

describe.each(["getPools", "getIncentivizePools"] as const)("%s pagination", method => {
  const pool = (id: number) => ({
    poolPath: `pool-${id}`,
    tokenA: { symbol: "A", path: "token-a" },
    tokenB: { symbol: "B", path: "token-b" },
    totalApr: "0",
    price: 1,
  });
  const setup = (...pages: unknown[]) => {
    const get = jest.fn();
    for (const page of pages) {
      if (page instanceof Error) {
        get.mockRejectedValueOnce(page);
      } else {
        get.mockResolvedValueOnce({ data: page });
      }
    }
    return { get, repository: new PoolRepositoryImpl({ get } as never, null, null) };
  };

  it("returns an empty inventory for an empty first page", async () => {
    const { get, repository } = setup({ data: [] });

    await expect(repository[method]()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("fetches past short pages, preserving every pool and the filter", async () => {
    const { get, repository } = setup({ data: [pool(1), pool(2)] }, { data: [pool(3)] }, { data: [] });

    const pools = await repository[method]();

    expect(pools.map(item => item.poolPath)).toEqual(["pool-1", "pool-2", "pool-3"]);
    const filter = method === "getIncentivizePools" ? "&incentivized=true" : "";
    expect(get.mock.calls.map(([request]) => request.url)).toEqual(
      [1, 2, 3].map(page => `/pools?page=${page}&limit=100${filter}`),
    );
  });

  it("fetches the empty page after an exact full page", async () => {
    const page = Array.from({ length: 100 }, (_, index) => pool(index));
    const { get, repository } = setup({ data: page }, { data: [] });

    const pools = await repository[method]();

    expect(pools.map(item => item.poolPath)).toEqual(page.map(item => item.poolPath));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["repeated first page", [[pool(1), pool(2)], [pool(1), pool(2)]]],
    ["clamped last page", [[pool(1)], [pool(2)], [pool(2)]]],
    ["overlapping pages", [[pool(1), pool(2)], [pool(2), pool(3)]]],
    ["duplicates within a page", [[pool(1), pool(1)]]],
  ])("rejects %s rather than returning an incorrect inventory", async (_description, pages) => {
    const { repository } = setup(...pages.map(data => ({ data })));

    await expect(repository[method]()).rejects.toThrow("Duplicate pool in paginated response");
  });

  it("propagates an error on a later page", async () => {
    const error = new Error("network failure");
    const { repository } = setup({ data: [pool(1)] }, error);

    await expect(repository[method]()).rejects.toThrow(error);
  });

  it("rejects malformed data on a later page", async () => {
    const { repository } = setup({ data: [pool(1)] }, { meta: {} });

    await expect(repository[method]()).rejects.toThrow("Invalid pool list response");
  });
});
