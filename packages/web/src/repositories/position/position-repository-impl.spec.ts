import { NetworkClient } from "@common/clients/network-client";
import { PositionRepositoryImpl } from "./position-repository-impl";

describe("PositionRepositoryImpl", () => {
  it("loads a single LP token by its full ID without converting raw token amounts", async () => {
    const id = "9007199254740993";
    const data = {
      lpTokenId: id, poolPath: "token-a:token-b:3000", owner: "g1owner", staked: false,
      tickLower: "-100", tickUpper: "100", liquidity: "10000000000000", tokenABalance: "196678919822",
      tokenBBalance: "1234567890000000000", unclaimedFeeAAmount: "1000000",
      unclaimedFeeBAmount: "2000000000000000000", usdValue: "0", closed: false, totalClaimedUsd: "0",
      tokenUri: "",
    };
    const get = jest.fn().mockResolvedValue({ status: 200, message: "OK", data: { data } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    const result = await repository.getPositionById(id);
    expect(get).toHaveBeenCalledWith({ url: `/positions/${id}`, timeout: undefined });
    expect(result).toMatchObject({
      lpTokenId: id, owner: "g1owner", poolPath: data.poolPath, liquidity: 10000000000000n,
      tokenABalance: "196678919822", tokenBBalance: "1234567890000000000",
      unclaimedFeeAAmount: "1000000", unclaimedFeeBAmount: "2000000000000000000",
    });
  });

  it("uses withClosed without sending the legacy closed query", async () => {
    const get = jest.fn().mockResolvedValue({
      status: 200,
      message: "OK",
      data: { data: { positions: [], totalCount: 0 } },
    });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    const result = await repository.getPositionsByAddress("g1address", {
      poolPath: "gno.land%2Fr%2Fpool",
      page: 2,
      limit: 10,
      withClosed: false,
      withAvailableStake: true,
    });

    expect(result).toEqual({ positions: [], totalCount: 0 });
    expect(get).toHaveBeenCalledWith({
      url: "/users/g1address/position?poolPath=gno.land%2Fr%2Fpool&page=2&limit=10&withClosed=false&withAvailableStake=true",
    });
  });

  it("rejects a successful response without position data instead of reporting no positions", async () => {
    const get = jest.fn().mockResolvedValue({ status: 200, message: "OK", data: {} });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await expect(repository.getPositionsByAddress("g1address")).rejects.toThrow("Invalid position list response");
  });

  it.each([true, false])("preserves the legacy stakedOnly=%s request", async stakedOnly => {
    const get = jest.fn().mockResolvedValue({ data: { data: { positions: [], totalCount: 0 } } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await repository.getPositionsByAddress("g1address", { poolPath: "gno.land%2Fr%2Fpool", stakedOnly });

    expect(get).toHaveBeenCalledWith({
      url: `/users/g1address/position?poolPath=gno.land%2Fr%2Fpool&stakedOnly=${stakedOnly}`,
    });
  });

  it.each([undefined, true, false])("serializes the optional staked=%s filter", async staked => {
    const get = jest.fn().mockResolvedValue({ data: { data: { positions: [], totalCount: 0 } } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await repository.getPositionsByAddress("g1address", { staked });

    expect(get).toHaveBeenCalledWith({
      url: `/users/g1address/position${staked === undefined ? "" : `?staked=${staked}`}`,
    });
  });

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])("does not send incompatible staked=%s and stakedOnly=%s filters", async (staked, stakedOnly) => {
    const get = jest.fn();
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await expect(repository.getPositionsByAddress("g1address", { staked, stakedOnly })).rejects.toThrow(
      "staked and stakedOnly cannot be combined",
    );
    expect(get).not.toHaveBeenCalled();
  });

  describe("getAllPositionsByAddress", () => {
    const createRepository = (pageSizes: number[], totalCount: number) => {
      const getPositionsByAddress = jest.fn();
      pageSizes.forEach((size, page) => {
        getPositionsByAddress.mockResolvedValueOnce({
          positions: Array.from({ length: size }, (_, index) => ({ lpTokenId: `${page * 50 + index}` })),
          totalCount,
        });
      });
      const repository = new PositionRepositoryImpl(null, null, null);
      repository.getPositionsByAddress = getPositionsByAddress;
      return { repository, getPositionsByAddress };
    };

    it.each([false, true])("fetches every page with staked=%s", async staked => {
      const { repository, getPositionsByAddress } = createRepository([50, 50, 3], 103);

      const result = await repository.getAllPositionsByAddress("g1address", { poolPath: "pool", staked });

      expect(result.positions).toHaveLength(103);
      expect(result.totalCount).toBe(103);
      expect(getPositionsByAddress).toHaveBeenCalledTimes(3);
      expect(getPositionsByAddress).toHaveBeenNthCalledWith(3, "g1address", {
        poolPath: "pool",
        staked,
        page: 3,
        limit: 50,
      });
    });

    it("rejects an incomplete result instead of presenting it as the full list", async () => {
      const { repository } = createRepository([50, 10], 200);

      await expect(repository.getAllPositionsByAddress("g1address")).rejects.toThrow("Incomplete position list response");
    });

    it("stops after the last page when totalCount is an exact multiple of the page size", async () => {
      const { repository, getPositionsByAddress } = createRepository([50, 50], 100);

      const result = await repository.getAllPositionsByAddress("g1address");

      expect(result.positions).toHaveLength(100);
      expect(getPositionsByAddress).toHaveBeenCalledTimes(2);
    });

    it("loads positions beyond the previous 100-page limit", async () => {
      const { repository } = createRepository([...Array(100).fill(50), 1], 5001);

      const result = await repository.getAllPositionsByAddress("g1address");
      expect(result.positions).toHaveLength(5001);
      expect(result.positions[5000].lpTokenId).toBe("5000");
    });

    it("restarts from page one when a shifted offset changes the total", async () => {
      const { repository, getPositionsByAddress } = createRepository([], 52);
      getPositionsByAddress
        .mockResolvedValueOnce({
          positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 1}` })),
          totalCount: 52,
        })
        .mockResolvedValueOnce({ positions: [{ lpTokenId: "52" }], totalCount: 51 })
        .mockResolvedValueOnce({
          positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 2}` })),
          totalCount: 51,
        })
        .mockResolvedValueOnce({ positions: [{ lpTokenId: "52" }], totalCount: 51 });

      const result = await repository.getAllPositionsByAddress("g1address", { poolPath: "pool", staked: false });

      expect(result.totalCount).toBe(51);
      expect(result.positions.map(position => position.lpTokenId)).toEqual(
        Array.from({ length: 51 }, (_, index) => `${index + 2}`),
      );
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2, 1, 2]);
      expect(getPositionsByAddress).toHaveBeenLastCalledWith("g1address", {
        poolPath: "pool", staked: false, page: 2, limit: 50,
      });
    });

    it("restarts after a duplicate and discards the abandoned scan", async () => {
      const { repository, getPositionsByAddress } = createRepository([], 51);
      const first = {
        positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 1}` })),
        totalCount: 51,
      };
      getPositionsByAddress
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce({ positions: [{ lpTokenId: "50" }], totalCount: 51 })
        .mockResolvedValueOnce({
          positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 2}` })),
          totalCount: 51,
        })
        .mockResolvedValueOnce({ positions: [{ lpTokenId: "52" }], totalCount: 51 });

      const result = await repository.getAllPositionsByAddress("g1address");

      expect(result.positions.map(position => position.lpTokenId)).toEqual(
        Array.from({ length: 51 }, (_, index) => `${index + 2}`),
      );
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2, 1, 2]);
    });

    it.each([49, 101])("fails after a bounded retry when the total keeps changing to %i", async changedTotal => {
      const { repository, getPositionsByAddress } = createRepository([], 51);
      const first = {
        positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 1}` })),
        totalCount: 51,
      };
      const changed = { positions: [{ lpTokenId: "51" }], totalCount: changedTotal };
      getPositionsByAddress
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(changed)
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(changed);

      await expect(repository.getAllPositionsByAddress("g1address")).rejects.toThrow("total changed");
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2, 1, 2]);
    });

    it("propagates a later-page failure after restarting a changed scan", async () => {
      const { repository, getPositionsByAddress } = createRepository([50], 52);
      getPositionsByAddress
        .mockResolvedValueOnce({ positions: [{ lpTokenId: "52" }], totalCount: 51 })
        .mockResolvedValueOnce({
          positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index + 2}` })),
          totalCount: 51,
        })
        .mockRejectedValueOnce(new Error("offline"));

      await expect(repository.getAllPositionsByAddress("g1address")).rejects.toThrow("offline");
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2, 1, 2]);
    });

    it("fails after a bounded retry when both scans contain duplicates", async () => {
      const { repository, getPositionsByAddress } = createRepository([], 100);
      const page = {
        positions: Array.from({ length: 50 }, (_, index) => ({ lpTokenId: `${index}` })),
        totalCount: 100,
      };
      getPositionsByAddress.mockResolvedValue(page);

      await expect(repository.getAllPositionsByAddress("g1address")).rejects.toThrow("duplicate");
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2, 1, 2]);
    });

    it("does not retry a later-page failure", async () => {
      const { repository, getPositionsByAddress } = createRepository([50], 51);
      getPositionsByAddress.mockRejectedValueOnce(new Error("offline"));

      await expect(repository.getAllPositionsByAddress("g1address")).rejects.toThrow("offline");
      expect(getPositionsByAddress.mock.calls.map(([, options]) => options.page)).toEqual([1, 2]);
    });
  });

  it("reads direct principal totals and encodes the optional pool scope", async () => {
    const summary = { stakedUsd: "123.45", unstakedUsd: "6.78", stakedCount: 1201, unstakedCount: 2 };
    const get = jest.fn().mockResolvedValue({ data: { data: summary } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await expect(repository.getPositionSummaryByAddress("g1address")).resolves.toEqual(summary);
    await expect(repository.getPositionSummaryByAddress("g1address", "gno.land/r/pool:a/b")).resolves.toEqual(summary);
    expect(get.mock.calls).toEqual([
      [{ url: "/users/g1address/position/summary" }],
      [{ url: "/users/g1address/position/summary?poolPath=gno.land%2Fr%2Fpool%3Aa%2Fb" }],
    ]);
  });

  it.each([
    undefined,
    { positionSummary: { stakedUsd: "1", unstakedUsd: "2", stakedCount: 1, unstakedCount: 1 } },
    { stakedUsd: "NaN", unstakedUsd: "0", stakedCount: 1, unstakedCount: 0 },
    { stakedUsd: "0", unstakedUsd: "0", stakedCount: -1, unstakedCount: 0 },
    { stakedUsd: "0", unstakedUsd: "0", stakedCount: 1.5, unstakedCount: 0 },
    { stakedUsd: 0, unstakedUsd: "0", stakedCount: 0, unstakedCount: 0 },
  ])("rejects unavailable or malformed principal totals: %j", async data => {
    const get = jest.fn().mockResolvedValue({ data: { data } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);
    await expect(repository.getPositionSummaryByAddress("g1address")).rejects.toThrow(
      "Invalid position summary response",
    );
  });

  it("accepts the original reward schema without principal totals", async () => {
    const rewards = {
      claimed: { swapFee: [], internalReward: [], externalReward: [] },
      claimable: { swapFee: [], internalReward: [], externalReward: [] },
      positionsWithSwapFee: [],
      positionsWithStakingReward: [],
      totalUsd: {
        claimed: { swapFee: "0", internalReward: "0", externalReward: "0", total: "0" },
        claimable: { swapFee: "0", internalReward: "0", externalReward: "0", total: "0" },
      },
    };
    const get = jest.fn().mockResolvedValue({ data: { data: rewards } });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);
    await expect(repository.getPositionRewardsByAddress("g1address")).resolves.toEqual(rewards);
    expect(get).toHaveBeenCalledWith({ url: "/users/g1address/position/reward" });
    await expect(repository.getPositionRewardsByAddress("g1address", "gno.land/r/pool:a/b")).resolves.toEqual(rewards);
    expect(get).toHaveBeenLastCalledWith({
      url: "/users/g1address/position/reward?poolPath=gno.land%2Fr%2Fpool%3Aa%2Fb",
    });
  });

  it("does not turn an unavailable position reward response into an empty claim history", async () => {
    const get = jest.fn().mockResolvedValue({ data: {} });
    const repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);

    await expect(repository.getPositionRewardsByAddressAndId("g1recipient", "42")).rejects.toThrow(
      "Missing position rewards response",
    );
  });
});
