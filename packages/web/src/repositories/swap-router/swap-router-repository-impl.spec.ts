import { NetworkClient } from "@common/clients/network-client";
import { WalletClient } from "@common/clients/wallet-client";
import {
  HttpDeleteRequestParam,
  HttpPostRequestParam,
  HttpPutRequestParam,
  HttpResponse,
} from "@common/clients/network-client/protocols";
import { TokenModel } from "@models/token/token-model";

import { GetRoutesResponse } from "./response/get-routes-response";
import { SwapRouterRepositoryImpl } from "./swap-router-repository-impl";

const createToken = (symbol: string, decimals: number): TokenModel => ({
  path: `gno.land/r/demo/${symbol.toLowerCase()}`,
  type: "GRC20",
  chainId: "dev.gnoswap",
  name: symbol,
  symbol,
  displaySymbol: symbol,
  decimals,
  logoURI: "",
  createdAt: "2026-05-19T00:00:00Z",
  priceID: `gno.land/r/demo/${symbol.toLowerCase()}`,
});

const createNetworkClient = (post: jest.Mock, response: unknown): NetworkClient => ({
  get: async <R>(): Promise<HttpResponse<R>> => ({ status: 200, message: "", data: response as R }),
  post: async <_T, R>(params: HttpPostRequestParam<_T>): Promise<HttpResponse<R>> => {
    post(params);
    const data = typeof response === "string" && params.responseParser ? params.responseParser(response) : response;
    return { status: 200, message: "", data: data as R };
  },
  put: async <T, R>(params: HttpPutRequestParam<T>): Promise<HttpResponse<R>> => {
    void params;
    return { status: 200, message: "", data: response as R };
  },
  delete: async <T, R>(params: HttpDeleteRequestParam<T>): Promise<HttpResponse<R>> => {
    void params;
    return { status: 200, message: "", data: response as R };
  },
});

describe("SwapRouterRepositoryImpl", () => {
  it("preserves numeric JSON route amounts before deriving any quotes", async () => {
    const response = String.raw`{"amount":62667447936264477,"feeAmount":62667447936264479,"originAmount":62667447936264477,"status":"SUCCESS","estimatedRoutes":[{"quote":100,"amountIn":62667447936264477,"amountOut":62667447936264479,"pools":[{"tokenA":"a","tokenB":"b","fee":3000,"price":1.25,"tokenABalance":100,"tokenBBalance":200,"poolPath":"literal \"amountIn\": 123"}]}]}`;
    const post = jest.fn();
    const repository = new SwapRouterRepositoryImpl(null, null, createNetworkClient(post, response));

    const result = await repository.getRoutes({
      inputToken: createToken("IN", 6),
      outputToken: createToken("OUT", 6),
      tokenAmount: "1",
      exactType: "EXACT_IN",
    });

    expect(result.amount).toBe("62667447936264477");
    expect(result.feeAmount).toBe("62667447936264479");
    expect(result.estimatedRoutes[0]).toMatchObject({
      quote: 100,
      amountIn: "62667447936264477",
      amountOut: "62667447936264479",
      pools: [{ fee: 3000, price: 1.25, tokenABalance: 100, tokenBBalance: 200, poolPath: "literal \"amountIn\": 123" }],
    });
    expect(result).not.toHaveProperty("originAmount");
    expect(post.mock.calls[0][0].responseParser).toEqual(expect.any(Function));
  });

  it("normalizes exact scientific notation and accepts safe numeric JSON quantities", async () => {
    const response = "{\"amount\":9.007199254740993e15,\"feeAmount\":9.007199254740995e15,\"estimatedRoutes\":[{\"quote\":100,\"amountIn\":15,\"amountOut\":\"2e3\",\"pools\":[]}]}";
    const repository = new SwapRouterRepositoryImpl(null, null, createNetworkClient(jest.fn(), response));
    const result = await repository.getRoutes({
      inputToken: createToken("IN", 6),
      outputToken: createToken("OUT", 6),
      tokenAmount: "1",
      exactType: "EXACT_IN",
    });

    expect(result.amount).toBe("9007199254740993");
    expect(result.feeAmount).toBe("9007199254740995");
    expect(result.estimatedRoutes[0]).toMatchObject({ amountIn: "15", amountOut: "2000", quote: 100 });
  });

  it.each([
    { amount: 9007199254740992, estimatedRoutes: [] },
    { amount: "1.5", estimatedRoutes: [] },
    { amount: "0", estimatedRoutes: [{ quote: 100, amountIn: 1, amountOut: Number.MAX_SAFE_INTEGER + 1, pools: [] }] },
  ])("rejects invalid or already-rounded quantities rather than inventing digits", async response => {
    const repository = new SwapRouterRepositoryImpl(null, null, createNetworkClient(jest.fn(), response));
    await expect(
      repository.getRoutes({
        inputToken: createToken("IN", 6),
        outputToken: createToken("OUT", 6),
        tokenAmount: "1",
        exactType: "EXACT_OUT",
      }),
    ).rejects.toThrow("Invalid route quantity");
  });

  it.each([
    [undefined, undefined],
    [null, null],
    ["1.5", null],
    [Number.MAX_SAFE_INTEGER + 1, null],
    [12, "12"],
  ])("keeps the quote available for optional fee %s", async (feeAmount, expected) => {
    const repository = new SwapRouterRepositoryImpl(
      null,
      null,
      createNetworkClient(jest.fn(), { amount: "100", feeAmount, estimatedRoutes: [], status: "SUCCESS" }),
    );
    const result = await repository.getRoutes({
      inputToken: createToken("IN", 6),
      outputToken: createToken("OUT", 6),
      tokenAmount: "1",
      exactType: "EXACT_IN",
    });

    expect(result.amount).toBe("100");
    expect(result.feeAmount).toBe(expected);
  });

  it("passes exact fee and gas strings through to the wallet", async () => {
    const sendTransaction = jest.fn().mockResolvedValue({ code: 0, status: "success", data: { hash: "hash" } });
    const walletClient = {
      getAddress: jest.fn().mockResolvedValue("g1user"),
      getWalletType: () => "ADENA",
      addEstablishedSite: jest.fn().mockResolvedValue(undefined),
      sendTransaction,
    } as unknown as WalletClient;
    const repository = new SwapRouterRepositoryImpl(null, walletClient, null);

    await repository.sendWrapToken({
      token: createToken("GNOT", 6),
      tokenAmount: "1",
      gasFee: "62667447936.264477",
      gasUsed: "9007199254740993",
    });

    expect(sendTransaction).toHaveBeenCalledWith(expect.objectContaining({
      gasFee: "62667447936264477",
      gasWanted: "9007199254740993",
    }));
  });

  it("sends the exact raw amount for a balance above Number.MAX_SAFE_INTEGER", async () => {
    // Regression: on-chain USDC balance 62667447936264477 was rounded to ...480 via Number()
    const post = jest.fn();
    const repository = new SwapRouterRepositoryImpl(
      null,
      null,
      createNetworkClient(post, { estimatedRoutes: [], amount: "0", feeAmount: "0", status: "SUCCESS" }),
    );

    await repository.getRoutes({
      inputToken: createToken("USDC", 6),
      outputToken: createToken("ATOM", 6),
      tokenAmount: "62667447936.264477",
      exactType: "EXACT_IN",
    });

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          amount: "62667447936264477",
        }),
      }),
    );
  });

  it("quotes native wrapper tokens through their wrapped path", async () => {
    const post = jest.fn();
    const repository = new SwapRouterRepositoryImpl(
      null,
      null,
      createNetworkClient(post, { estimatedRoutes: [], amount: "0", feeAmount: "0", status: "SUCCESS" }),
    );

    await repository.getRoutes({
      inputToken: {
        ...createToken("BUBBLE", 6),
        type: "Native",
        wrappedPath: "gno.land/r/demo/wbubble.BUBBLE",
      },
      outputToken: createToken("OUT", 6),
      tokenAmount: "1.25",
      exactType: "EXACT_IN",
    });

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          inputTokenPath: "gno.land/r/demo/wbubble.BUBBLE",
          amount: "1250000",
        }),
      }),
    );
  });

  it("uses output token decimals for exact-out route quotes", async () => {
    const response: GetRoutesResponse = {
      estimatedRoutes: [],
      amount: "0",
      feeAmount: "0",
      status: "SUCCESS",
    };
    const post = jest.fn();
    const networkClient: NetworkClient = {
      get: async <R>(): Promise<HttpResponse<R>> => ({ status: 200, message: "", data: response as R }),
      post: async <_T, R>(params: HttpPostRequestParam<_T>): Promise<HttpResponse<R>> => {
        post(params);
        return { status: 200, message: "", data: response as R };
      },
      put: async <T, R>(params: HttpPutRequestParam<T>): Promise<HttpResponse<R>> => {
        void params;
        return {
          status: 200,
          message: "",
          data: response as R,
        };
      },
      delete: async <T, R>(params: HttpDeleteRequestParam<T>): Promise<HttpResponse<R>> => {
        void params;
        return {
          status: 200,
          message: "",
          data: response as R,
        };
      },
    };
    const repository = new SwapRouterRepositoryImpl(null, null, networkClient);

    await repository.getRoutes({
      inputToken: createToken("IN", 6),
      outputToken: createToken("OUT", 8),
      tokenAmount: "1.23",
      exactType: "EXACT_OUT",
    });

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          amount: "123000000",
        }),
      }),
    );
  });
});
