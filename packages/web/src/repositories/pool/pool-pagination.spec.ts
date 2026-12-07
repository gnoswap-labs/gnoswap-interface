import { NetworkClient } from "@common/clients/network-client";
import { initialPool } from "@models/pool/pool-model";
import { PoolResponse } from "./response/pool-list-response";
import { PoolRepositoryImpl } from "./pool-repository-impl";

const makePool = (index: number): PoolResponse => ({
  ...initialPool,
  poolPath: `pool-${index}`,
  id: `pool-${index}`,
  tokenA: { ...initialPool.tokenA, path: `token-${index}`, symbol: `TOKEN${index}` },
  tokenB: { ...initialPool.tokenB, path: "quote", symbol: "QUOTE" },
  apr: 0,
  totalApr: "0",
});

const makeNetwork = (count: number, failedPage?: number, invalidPage?: number) => {
  const pools = Array.from({ length: count }, (_, index) => makePool(index));
  const get = jest.fn(async ({ url }: { url: string }) => {
    const query = new URL(url, "http://test").searchParams;
    const page = Number(query.get("page") ?? 1);
    const limit = Number(query.get("limit") ?? 100);
    if (page === failedPage) throw new Error("page request failed");
    return {
      status: 200,
      message: "Success",
      data: { data: page === invalidPage ? null : pools.slice((page - 1) * limit, page * limit) },
    };
  });
  return { network: { get } as unknown as NetworkClient, get };
};

describe.each(["getPools", "getIncentivizePools"] as const)("%s pagination", method => {
  it.each([0, 100, 101, 250])("returns the complete inventory of %i pools", async count => {
    const { network, get } = makeNetwork(count);
    const repository = new PoolRepositoryImpl(network, null, null);

    const pools = await repository[method]();

    expect(pools.map(pool => pool.poolPath)).toEqual(Array.from({ length: count }, (_, i) => `pool-${i}`));
    expect(get).toHaveBeenCalledTimes(Math.ceil(count / 100) + 1);
    if (method === "getIncentivizePools") {
      for (const [request] of get.mock.calls) {
        expect(new URL(request.url, "http://test").searchParams.get("incentivized")).toBe("true");
      }
    }
  });

  it("rejects a later failed page rather than returning the first page", async () => {
    const { network } = makeNetwork(101, 2);
    const repository = new PoolRepositoryImpl(network, null, null);
    await expect(repository[method]()).rejects.toThrow("page request failed");
  });

  it("rejects a malformed later page rather than returning a partial inventory", async () => {
    const { network } = makeNetwork(101, undefined, 2);
    const repository = new PoolRepositoryImpl(network, null, null);
    await expect(repository[method]()).rejects.toThrow("Invalid pool list response");
  });
});

it("retains the encoded address filter on every incentivized page", async () => {
  const { network, get } = makeNetwork(101);
  const repository = new PoolRepositoryImpl(network, null, null);
  await repository.getIncentivizePools("g1abc/?:");
  expect(get.mock.calls.map(([request]) => new URL(request.url, "http://test").searchParams.get("address"))).toEqual([
    "g1abc/?:",
    "g1abc/?:",
    "g1abc/?:",
  ]);
});
