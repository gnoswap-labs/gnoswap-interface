import { createServer } from "http";
import { AddressInfo } from "net";
import { AxiosClient } from "@common/clients/network-client/axios-client";
import { NetworkClient } from "@common/clients/network-client";
import { initialPool, PoolModel } from "@models/pool/pool-model";

import { PoolRepositoryImpl } from "./pool-repository-impl";
import { PoolRepositoryMock } from "./pool-repository-mock";
import { PoolPageResponse } from "./response";

const pool = (index: number): PoolModel => ({
  ...initialPool,
  poolPath: `pool-${index}`,
  id: `pool-${index}`,
  tokenA: { ...initialPool.tokenA, path: `token-${index}`, name: `Token ${index}`, symbol: `T${index}` },
  tokenB: { ...initialPool.tokenB, path: "common", name: "Common", symbol: "COM" },
  incentivized: index % 2 === 0,
  tvl: String(index),
  totalApr: String(index),
  stakingApr: String(102 - index),
  fee: "3000",
});

describe("pool page repository", () => {
  it("forwards every filter, including false and encoded paths, and maps the response", async () => {
    const item = { ...pool(101), id: undefined, totalApr: "12.5", stakingApr: "6.5", hasStakedPosition: true };
    const get = jest.fn().mockResolvedValue({ data: { message: "success", data: [item], totalCount: 101 } });
    const repository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
    const params = {
      page: 2,
      limit: 20,
      search: "name + symbol/#",
      incentivized: false,
      sortBy: "stakingApr" as const,
      sortDir: "asc" as const,
      tokenPath: "gno.land/r/a?x=1",
      tokenPathB: "gno.land/r/b#x",
      minTvl: 0.01,
      address: "g1/address",
    };

    const result = await repository.getPoolPage(params);

    const url = new URL(get.mock.calls[0][0].url, "https://example.test/v1/");
    expect(url.pathname).toBe("/pools");
    expect(Object.fromEntries(url.searchParams)).toEqual(
      Object.fromEntries(
        Object.entries(params).map(([key, value]) => [key === "incentivized" ? "incentiveFilter" : key, String(value)]),
      ),
    );
    expect(result.totalCount).toBe(101);
    expect(result.items[0]).toEqual(expect.objectContaining({ id: "pool-101", apr: "12.5", stakingApr: "6.5", hasStakedPosition: true }));
  });

  it("reads v1 page metadata through the real transport without changing legacy array responses", async () => {
    const urls: string[] = [];
    const item = { ...pool(101), id: undefined, totalApr: "12.5", stakingApr: undefined, hasStakedPosition: true };
    const server = createServer((request, response) => {
      response.setHeader("Access-Control-Allow-Origin", "*");
      response.setHeader("Access-Control-Allow-Headers", "content-type");
      response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      if (request.method === "OPTIONS") {
        response.writeHead(204).end();
        return;
      }
      urls.push(request.url!);
      const url = new URL(request.url!, "http://localhost");
      const filter = url.searchParams.get("incentiveFilter");
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(
        url.pathname === "/v1/pools"
          ? { message: "success", data: filter === "false" ? [] : [item], totalCount: filter === "false" ? 33 : 101 }
          : { message: "success", data: pool(1) },
      ));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject).listen(0, "127.0.0.1", resolve);
    });
    const address = server.address() as AddressInfo;
    const client = new AxiosClient(`http://127.0.0.1:${address.port}/v1`);
    const repository = new PoolRepositoryImpl(client, null, null);

    try {
      const page = await repository.getPoolPage({ page: 2, limit: 20, incentivized: true });
      expect(page.totalCount).toBe(101);
      expect(page.items[0]).toEqual(expect.objectContaining({
        id: "pool-101",
        apr: "12.5",
        stakingApr: "12.5",
        hasStakedPosition: true,
      }));
      await expect(repository.getPoolPage({ page: 99, limit: 20, incentivized: false })).resolves.toEqual({
        items: [],
        totalCount: 33,
      });
      const legacyResponse = await client.get<PoolPageResponse>({ url: "/pools" });
      expect(legacyResponse.data.data).toEqual([expect.objectContaining({ poolPath: "pool-101" })]);
      expect(legacyResponse.data.totalCount).toBe(101);
      await repository.getPoolDetailByPoolPath("pool-1");
      expect(urls).toEqual([
        "/v1/pools?page=2&limit=20&incentiveFilter=true&sortBy=tvl&sortDir=desc",
        "/v1/pools?page=99&limit=20&incentiveFilter=false&sortBy=tvl&sortDir=desc",
        "/v1/pools",
        "/v1/pools/pool-1",
      ]);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it("rejects unavailable or malformed page data instead of reporting an empty result", async () => {
    await expect(new PoolRepositoryImpl(null, null, null).getPoolPage({ page: 1, limit: 20 })).rejects.toThrow();
    for (const data of [{ data: [] }, { data: { items: [] }, totalCount: 0 }, { data: [], totalCount: "0" }]) {
      const get = jest.fn().mockResolvedValue({ data });
      const repository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
      await expect(repository.getPoolPage({ page: 1, limit: 20 })).rejects.toThrow("Invalid pool page response");
    }
  });

  it("retains the page contract's default TVL ordering while honoring a requested direction", async () => {
    const get = jest.fn().mockResolvedValue({ data: { message: "success", data: [], totalCount: 0 } });
    const repository = new PoolRepositoryImpl({ get } as unknown as NetworkClient, null, null);
    await expect(repository.getPoolPage({ page: 1, limit: 20, sortDir: "asc" })).resolves.toEqual({
      items: [],
      totalCount: 0,
    });
    const url = new URL(get.mock.calls[0][0].url, "https://example.test/v1/");
    expect(Object.fromEntries(url.searchParams)).toEqual({ page: "1", limit: "20", sortBy: "tvl", sortDir: "asc" });
  });

  it("filters the whole fixture before paging, including reverse token pairs and exclusive TVL", async () => {
    const pools = Array.from({ length: 101 }, (_, index) => pool(index + 1));
    const repository = new PoolRepositoryMock(pools);

    await expect(repository.getPoolPage({ page: 1, limit: 3, search: "t101" })).resolves.toEqual({
      items: [pools[100]],
      totalCount: 1,
    });
    await expect(
      repository.getPoolPage({ page: 1, limit: 3, tokenPath: "common", tokenPathB: "token-101", minTvl: 100 }),
    ).resolves.toEqual({ items: [pools[100]], totalCount: 1 });
    await expect(
      repository.getPoolPage({ page: 1, limit: 3, tokenPath: "common", tokenPathB: "token-101", minTvl: 101 }),
    ).resolves.toEqual({ items: [], totalCount: 0 });
    const page = await repository.getPoolPage({ page: 2, limit: 2, incentivized: false, sortBy: "stakingApr", sortDir: "asc" });
    expect(page.totalCount).toBe(51);
    expect(page.items.map(item => item.poolPath)).toEqual(["pool-97", "pool-95"]);
  });

  it("orders pair symbols and displayed fees globally before slicing, with stable path ties", async () => {
    const makePair = (index: number, symbolA: string, symbolB: string, fee: string): PoolModel => ({
      ...pool(index),
      tokenA: { ...pool(index).tokenA, symbol: symbolA },
      tokenB: { ...pool(index).tokenB, symbol: symbolB },
      fee,
    });
    const fixtures = [
      makePair(4, "C", "A", "3000"),
      makePair(3, "A", "B", "3000"),
      makePair(2, "A", "B", "500"),
      makePair(1, "A", "A", "3000"),
      makePair(5, "A", "B", "500"),
    ];
    const repository = new PoolRepositoryMock(fixtures);

    const ascending = await repository.getPoolPage({ page: 1, limit: 3, sortBy: "pairName", sortDir: "asc" });
    expect(ascending.totalCount).toBe(5);
    expect(ascending.items.map(item => item.poolPath)).toEqual(["pool-1", "pool-2", "pool-5"]);
    const descending = await repository.getPoolPage({ page: 1, limit: 3, sortBy: "pairName", sortDir: "desc" });
    expect(descending.items.map(item => item.poolPath)).toEqual(["pool-4", "pool-3", "pool-2"]);
  });
});
