import { isNotNullString, isAmount, isArray } from "./data-check-util";

describe("data-check-util.improved", () => {
  describe("isNotNullString", () => {
    it("should return true for valid strings", () => {
      expect(isNotNullString("hello")).toBe(true);
      expect(isNotNullString("")).toBe(true);
      expect(isNotNullString("   ")).toBe(true);
    });

    it("should return false for non-strings", () => {
      expect(isNotNullString(123)).toBe(false);
      expect(isNotNullString(null)).toBe(false);
      expect(isNotNullString(undefined)).toBe(false);
      expect(isNotNullString({})).toBe(false);
      expect(isNotNullString([])).toBe(false);
      expect(isNotNullString(true)).toBe(false);
    });
  });

  describe("isAmount", () => {
    it("should return true for valid amounts", () => {
      expect(isAmount("123")).toBe(true);
      expect(isAmount("123.45")).toBe(true);
      expect(isAmount("123,45")).toBe(true);
      expect(isAmount("0")).toBe(true);
      expect(isAmount("0.0")).toBe(true);
      expect(isAmount("123.")).toBe(true);
      expect(isAmount("123,")).toBe(true);
    });

    it("should return false for invalid amounts", () => {
      expect(isAmount("")).toBe(false);
      expect(isAmount("abc")).toBe(false);
      expect(isAmount("12.34.56")).toBe(false);
      expect(isAmount(".123")).toBe(false);
      expect(isAmount("-123")).toBe(false);
      expect(isAmount("+123")).toBe(false);
    });
  });

  describe("isArray", () => {
    it("should return true for arrays", () => {
      expect(isArray([])).toBe(true);
      expect(isArray([1, 2, 3])).toBe(true);
      expect(isArray([])).toBe(true);
      expect(isArray(new Array(5))).toBe(true);
      expect(isArray(["a", 1, true, {}])).toBe(true);
      expect(isArray([{}])).toBe(true);
    });

    it("should return false for non-arrays", () => {
      expect(isArray({})).toBe(false);
      expect(isArray("array")).toBe(false);
      expect(isArray(123)).toBe(false);
      expect(isArray(null)).toBe(false);
      expect(isArray(undefined)).toBe(false);
      expect(isArray(() => [])).toBe(false);
      expect(isArray(new Set())).toBe(false);
      expect(isArray(new Map())).toBe(false);
    });

    it("should work as type guard", () => {
      const value: unknown = [1, 2, 3];
      if (isArray(value)) {
        // TypeScript should know value is an array here
        expect(value.length).toBe(3);
        expect(Array.isArray(value)).toBe(true);
      }
    });
  });
});
