import { Tm2Client } from "@gnolang/tm2-rpc";

import { GnoProvider } from "./gno-provider";

const mockStatus = jest.fn();

jest.mock("@gnolang/tm2-rpc", () => ({
  Tm2Client: {
    create: jest.fn(async () => ({
      status: mockStatus,
    })),
  },
}));

describe("GnoProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("creates a provider without waiting on a status RPC round trip", async () => {
    const provider = await GnoProvider.create("https://rpc.example.com");

    expect(provider).toBeInstanceOf(GnoProvider);
    expect(Tm2Client.create).toHaveBeenCalledTimes(1);
    expect(mockStatus).not.toHaveBeenCalled();
  });

  it("resolves verifyConnection when status succeeds", async () => {
    mockStatus.mockResolvedValueOnce({ node_info: { network: "test4" } });

    const provider = await GnoProvider.create("https://rpc.example.com");
    await expect(provider.verifyConnection()).resolves.toBeUndefined();
    expect(mockStatus).toHaveBeenCalledTimes(1);
  });

  it("rejects verifyConnection when status fails or times out", async () => {
    jest.useFakeTimers();
    mockStatus.mockReturnValueOnce(new Promise(() => undefined));

    const provider = await GnoProvider.create("https://rpc.example.com", { connectTimeoutMs: 1_000 });
    const verification = provider.verifyConnection();

    jest.advanceTimersByTime(1_000);

    await expect(verification).rejects.toThrow("Timed out connecting to the RPC node at https://rpc.example.com");
  });
});
