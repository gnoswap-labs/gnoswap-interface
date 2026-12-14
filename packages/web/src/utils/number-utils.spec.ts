import BigNumber from "bignumber.js";
import { rawToDisplayAmount, toKMBFormat, toNumberFormat, toUnitFormat } from "./number-utils";

describe("bignumber.js convert to format string", () => {
  test("123123123.123123123 to 123,123,123.123123123", () => {
    const bigNumber = BigNumber("123123123.123123123");

    expect(toNumberFormat(bigNumber)).toBe("123,123,123.123123123");
  });

  test("decimal places is 3, 123123123.123123123 to 123,123,123.123", () => {
    const bigNumber = BigNumber("123123123.123123123");

    expect(toNumberFormat(bigNumber, 3)).toBe("123,123,123.123");
  });
});

describe("The toUnitFormat function returns a value represented in numeric units and up to two decimal places.", () => {
  test("12345.6789 to $12.35K", () => {
    const num = 12345.6789;
    expect(toUnitFormat(num, true, true)).toBe("$12.35K");
  });

  test("-12345.6789 to -12.35K", () => {
    const num = -12345.6789;
    expect(toUnitFormat(num, false, true)).toBe("-12.35K");
  });
});

describe("rawToDisplayAmount", () => {
  it("should convert raw amount with decimals correctly", () => {
    expect(rawToDisplayAmount("1000000", 6)).toBe(1);
    expect(rawToDisplayAmount("1500000", 6)).toBe(1.5);
    expect(rawToDisplayAmount("100", 6)).toBe(0.0001);
    expect(rawToDisplayAmount("1234567", 6)).toBe(1.234567);
  });

  it("should handle different decimal places", () => {
    expect(rawToDisplayAmount("1000", 3)).toBe(1);
    expect(rawToDisplayAmount("1000000000", 9)).toBe(1);
    expect(rawToDisplayAmount("1000000000000000000", 18)).toBe(1);
  });

  it("should handle string and number inputs", () => {
    expect(rawToDisplayAmount("1000000", 6)).toBe(1);
    expect(rawToDisplayAmount(1000000, 6)).toBe(1);
  });

  it("should handle zero values", () => {
    expect(rawToDisplayAmount("0", 6)).toBe(0);
    expect(rawToDisplayAmount(0, 6)).toBe(0);
  });

  it("should handle null and undefined values", () => {
    expect(rawToDisplayAmount(null, 6)).toBe(0);
    expect(rawToDisplayAmount(undefined, 6)).toBe(0);
  });

  it("should handle very small amounts", () => {
    expect(rawToDisplayAmount("1", 6)).toBe(0.000001);
    expect(rawToDisplayAmount("10", 6)).toBe(0.00001);
  });

  it("should handle very large amounts", () => {
    expect(rawToDisplayAmount("1000000000000", 6)).toBe(1000000);
  });
});

describe("toKMBFormat", () => {
  it.each([
    ["999990000000", true, "$999.99B"],
    ["999990000000.01", true, ">$999.99B"],
    ["1343010052697.75", true, ">$999.99B"],
    ["1343010052697.75", false, ">999.99B"],
  ] as const)("formats %s (USD: %s) as %s", (value, usd, expected) => {
    expect(toKMBFormat(value, { usd })).toBe(expected);
  });
});
