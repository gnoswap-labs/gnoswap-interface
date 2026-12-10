import { canPoolToken, canSendToken, isXgnsToken } from "./token-restrictions";

describe("token restrictions", () => {
  it.each(["gno.land/r/gnoswap/gov/xgns", "gno.land/r/gnoswap/gov/xgns.xGNS"])("recognizes xGNS by its path %s", path => {
    expect(isXgnsToken({ path })).toBe(true);
    expect(canSendToken({ path })).toBe(false);
    expect(canPoolToken({ path })).toBe(false);
  });

  it("does not take a token for xGNS because of its symbol or a similar path", () => {
    for (const path of ["gno.land/r/other/xgns", "gno.land/r/gnoswap/gov/xgns2", "gno.land/r/gnoswap/gov/xgns.other"]) {
      expect(isXgnsToken({ path })).toBe(false);
      expect(canPoolToken({ path })).toBe(true);
    }
    expect(isXgnsToken(null)).toBe(false);
  });

  it("keeps non-tradable tokens sendable but not poolable, and tokens without tradability metadata both", () => {
    const path = "gno.land/r/test/token";
    const nonTradable = { path, tradable: false };

    expect(canSendToken(nonTradable)).toBe(true);
    expect(canPoolToken({ path, tradable: false })).toBe(false);
    expect(canPoolToken({ path })).toBe(true);
    expect(canPoolToken({ path, tradable: true })).toBe(true);
    expect(canPoolToken(null)).toBe(false);
  });
});
