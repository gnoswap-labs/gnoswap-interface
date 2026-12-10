import { useQuery } from "@tanstack/react-query";

import { useGnoswapContext } from "@hooks/common/use-gnoswap-context";
import { QUERY_KEY } from "../query-keys";
import { useGetTokens } from "./use-get-tokens";
import { useGetTradableTokens } from "./use-get-tradable-tokens";

jest.mock("@tanstack/react-query", () => ({
  useQuery: jest.fn(),
}));

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: jest.fn(),
}));

describe("useGetTradableTokens", () => {
  const getTokens = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useGnoswapContext as jest.Mock).mockReturnValue({ tokenRepository: { getTokens } });
    (useQuery as jest.Mock).mockReturnValue({});
  });

  it("asks the API for tradable tokens only, for either verification state", async () => {
    useGetTradableTokens(false);
    useGetTradableTokens(true);
    const [falseOptions, trueOptions] = (useQuery as jest.Mock).mock.calls.map(([options]) => options);

    await falseOptions.queryFn();
    await trueOptions.queryFn();

    expect(getTokens).toHaveBeenNthCalledWith(1, false, { tradable: true });
    expect(getTokens).toHaveBeenNthCalledWith(2, true, { tradable: true });
  });

  it("drops explicitly non-tradable tokens without dropping older metadata", () => {
    useGetTradableTokens(true);
    const { select } = (useQuery as jest.Mock).mock.calls[0][0];
    const tokens = [{ path: "a" }, { path: "b", tradable: false }, { path: "c", tradable: true }];
    expect(select({ tokens }).tokens).toEqual([tokens[0], tokens[2]]);
  });

  it("caches apart from the unfiltered token list and per verification state", () => {
    useGetTokens(true);
    useGetTradableTokens(true);
    useGetTradableTokens(false);
    const [listOptions, tradableTrueOptions, tradableFalseOptions] = (useQuery as jest.Mock).mock.calls.map(
      ([options]) => options,
    );

    expect(tradableTrueOptions.queryKey).toEqual([QUERY_KEY.tradableTokens, true]);
    expect(tradableFalseOptions.queryKey).toEqual([QUERY_KEY.tradableTokens, false]);
    expect(listOptions.queryKey).toEqual([QUERY_KEY.tokens, true]);
    expect(QUERY_KEY.tradableTokens).not.toBe(QUERY_KEY.tokens);
  });

  it("preserves query options as the second argument", () => {
    const options = { enabled: false };

    useGetTradableTokens(true, options);

    expect((useQuery as jest.Mock).mock.calls[0][0]).toMatchObject(options);
  });
});
