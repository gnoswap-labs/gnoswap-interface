import type { TokenModel } from "@models/token/token-model";
import { makeDisplayPrice } from "@utils/pool-utils";
import { tickToPrice } from "@utils/swap-utils";
import { resolvePoolAddStartingTick, snapPoolAddStartingTick } from "./EarnAddLiquidityContainer.utils";

const makeToken = (symbol: string, decimals: number, path = `gno.land/r/demo/${symbol.toLowerCase()}`): TokenModel => ({
  path,
  type: "GRC20",
  chainId: "test-chain",
  name: symbol,
  symbol,
  displaySymbol: symbol,
  decimals,
  logoURI: "",
  createdAt: "",
  priceID: symbol,
});

const resolvePoolAddStartingPrice = (price: string, tokenA: TokenModel, tokenB: TokenModel, tickSpacing: number) => {
  const tick = resolvePoolAddStartingTick(price, tokenA, tokenB, tickSpacing);
  return tick === null ? null : tickToPrice(tick);
};

describe("pool add starting price conversion", () => {
  const foo = makeToken("FOO", 4, "gno.land/r/demo/defi/foo20");
  const gnot = {
    ...makeToken("GNOT", 6, "ugnot"),
    type: "Native",
    wrappedPath: "gno.land/r/gnoland/wugnot",
  } as TokenModel;

  it("converts display price to sorted pool raw price when base token is first in pool order", () => {
    const rawStartingPrice = resolvePoolAddStartingPrice("1", foo, gnot, 60);

    expect(rawStartingPrice).toBeCloseTo(100.26028108160831);
  });

  it("inverts display price before snapping when base token is second in pool order", () => {
    const rawStartingPrice = resolvePoolAddStartingPrice("1", gnot, foo, 60);
    const compareTokenPrice = rawStartingPrice ? 1 / rawStartingPrice : 0;
    const displayPrice = makeDisplayPrice(compareTokenPrice, gnot, foo);

    expect(rawStartingPrice).toBeCloseTo(100.26028108160831);
    expect(displayPrice).toBeCloseTo(0.997404535477);
    expect(displayPrice).not.toBeCloseTo(10_000);
  });

  it("resnaps the original exact pool tick without applying the decimal conversion again", () => {
    const tick = resolvePoolAddStartingTick("1", gnot, foo, 60);
    expect(tick).not.toBeNull();
    expect(snapPoolAddStartingTick(tick!, 60)).toBe(tick);
  });

  it("snaps prices that differ below JS number precision to opposite ticks", () => {
    const a = makeToken("A", 6, "gno.land/r/demo/a");
    const b = makeToken("B", 6, "gno.land/r/demo/b");
    expect(resolvePoolAddStartingPrice("1.0000499987500624960940233", a, b, 1)).toBe(1);
    expect(resolvePoolAddStartingPrice("1.0000499987500624960940235", a, b, 1)).toBeGreaterThan(1);
  });

  it("rejects empty or invalid starting prices", () => {
    expect(resolvePoolAddStartingPrice("", gnot, foo, 60)).toBeNull();
    expect(resolvePoolAddStartingPrice("0", gnot, foo, 60)).toBeNull();
    expect(resolvePoolAddStartingTick("1", gnot, foo, 0)).toBeNull();
  });
});
