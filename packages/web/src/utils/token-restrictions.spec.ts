import { canPoolToken, isXgnsToken } from "./token-restrictions";

describe("token restrictions", () => {
  it.each(["gno.land/r/gnoswap/gov/xgns", "gno.land/r/gnoswap/gov/xgns.xGNS"])("recognizes xGNS by its path %s", path => {
    expect(isXgnsToken({ path })).toBe(true);
    expect(canPoolToken({ path })).toBe(false);
  });

  it("does not take a token for xGNS because of its symbol or a similar path", () => {
    for (const path of ["gno.land/r/other/xgns", "gno.land/r/gnoswap/gov/xgns2", "gno.land/r/gnoswap/gov/xgns.other"]) {
      expect(isXgnsToken({ path })).toBe(false);
      expect(canPoolToken({ path })).toBe(true);
    }
    expect(isXgnsToken(null)).toBe(false);
  });

  it("rejects non-tradable tokens from pools but accepts missing tradability metadata", () => {
    const path = "gno.land/r/test/token";
    expect(canPoolToken({ path, tradable: false })).toBe(false);
    expect(canPoolToken({ path })).toBe(true);
    expect(canPoolToken({ path, tradable: true })).toBe(true);
    expect(canPoolToken(null)).toBe(false);
  });
});
