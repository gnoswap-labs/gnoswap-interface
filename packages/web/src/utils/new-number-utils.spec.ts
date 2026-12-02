import BigNumber from "bignumber.js";
import { formatOtherPrice, formatPoolPairAmount, formatPrice, formatTokenAmount } from "./new-number-utils";

describe("formatPrice minimum display limit", () => {
  it("uses the configured minimum label for positive values below the limit", () => {
    expect(formatPrice("0.000000113", { isKMB: false, minLimit: 0.01 })).toBe("<$0.01");
  });

  it("keeps the exact minimum value on the existing formatting path", () => {
    expect(formatPrice("0.01", { isKMB: false, minLimit: 0.01 })).toBe("$0.0100");
  });

  it("keeps zero displayed as zero", () => {
    expect(formatPrice("0", { isKMB: false, minLimit: 0.01 })).toBe("$0");
  });

  it("keeps values above the minimum on the existing formatting path", () => {
    expect(formatPrice("0.123", { isKMB: false, minLimit: 0.01 })).toBe("$0.123");
  });
});

describe("formatPoolPairAmount", () => {
  it.each([
    ["1.000000123", 9, "1.000000123"],
    ["1.000000000000000123", 18, "1.000000000000000123"],
    ["1.000000123999", 9, "1.000000123"],
    ["1.123450000", 9, "1.12345"],
    ["1.000000000", 9, "1"],
    ["1000", 9, "1,000"],
    ["1,000.000000123", 9, "1,000.000000123"],
    ["1.123456789", 6, "1.123456"],
    ["0", 9, "0"],
  ])("formats %s at %i decimals as %s without losing significant digits", (amount, decimals, expected) => {
    expect(formatPoolPairAmount(amount, { decimals, isKMB: false })).toBe(expected);
  });

  it("keeps arbitrary precision when no decimal limit is supplied", () => {
    expect(formatPoolPairAmount(new BigNumber("1.000000000000000123"), { isKMB: false })).toBe("1.000000000000000123");
  });

  it("preserves sub-unit amounts when minimum limiting is disabled", () => {
    expect(formatPoolPairAmount("0.000000123", { decimals: 9, isKMB: false, minLimit: null, hasMinLimit: false })).toBe(
      "0.000000123",
    );
  });

  it.each([
    ["0.009", {}, "<0.01"],
    ["0.0000000001", { decimals: 9, minLimit: null }, "<1e-9"],
    ["1234.56789", {}, "1.23K"],
    ["1234567.89", {}, "1.23M"],
    ["1234567890", {}, "1.23B"],
    [null, {}, "-"],
    [undefined, {}, "-"],
    ["invalid", {}, "-"],
  ])("preserves existing threshold, abbreviation, and missing-value behavior for %s", (amount, options, expected) => {
    expect(formatPoolPairAmount(amount, options)).toBe(expected);
  });
});

describe("exact quantity formatting", () => {
  it("preserves integer trailing zeroes without a fractional part", () => {
    expect(formatPrice("90071992547409930", { usd: false, isKMB: false, greaterThan1Decimals: 0 })).toBe(
      "90,071,992,547,409,930",
    );
  });

  it("keeps significant fractional digits above number precision", () => {
    expect(formatOtherPrice("1.000000000000000123", { usd: false, isKMB: false, decimals: 18 })).toBe(
      "1.000000000000000123",
    );
  });

  it("keeps an exact decimal below 1e-7 visible instead of abbreviating it to zero", () => {
    expect(formatPrice(BigNumber("1e-8"), { usd: false })).toBe("1.00e-8");
  });

  it("renders a zero string the same as numeric zero rather than as a minimum amount", () => {
    expect(formatTokenAmount("0", { decimals: 6, suffix: "GNOT" })).toBe("0 GNOT");
  });

  it("applies a zero-decimal limit before rounding down", () => {
    expect(formatTokenAmount("0.5", { decimals: 0, isKMB: false })).toBe("<1");
    expect(formatTokenAmount("1234.56789", { decimals: 0, isKMB: false })).toBe("1,234");
    expect(formatTokenAmount("0", { decimals: 0, isKMB: false })).toBe("0");
  });
});
