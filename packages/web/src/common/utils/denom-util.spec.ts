import { textToBalances } from "./denom-util";

describe("denom-util", () => {
  describe("textToBalances", () => {
    it("should parse single balance", () => {
      const result = textToBalances("100GNOT");
      expect(result).toHaveLength(1);
      expect(result[0].amount).toBe(100);
      expect(result[0].currency).toBe("GNOT");
    });

    it("should parse multiple balances", () => {
      const result = textToBalances("100GNOT,50ATOM,25ETH");
      expect(result).toHaveLength(3);
      expect(result[0]).toEqual({ amount: 100, currency: "GNOT" });
      expect(result[1]).toEqual({ amount: 50, currency: "ATOM" });
      expect(result[2]).toEqual({ amount: 25, currency: "ETH" });
    });

    it("should handle decimal amounts", () => {
      const result = textToBalances("100.5GNOT,50.25ATOM");
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ amount: 100.5, currency: "GNOT" });
      expect(result[1]).toEqual({ amount: 50.25, currency: "ATOM" });
    });

    it("should handle amounts with spaces", () => {
      const result = textToBalances("100 GNOT, 50 ATOM");
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ amount: 100, currency: "GNOT" });
      expect(result[1]).toEqual({ amount: 50, currency: "ATOM" });
    });

    it("should handle quoted amounts", () => {
      const result = textToBalances("\"100GNOT\"");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ amount: 100, currency: "GNOT" });
    });

    it("should return empty amount for empty string", () => {
      const result = textToBalances("");
      expect(result).toHaveLength(1);
      // Assuming amountEmptyNumberInit is { amount: 0, currency: "" }
      expect(result[0]).toHaveProperty("amount");
      expect(result[0]).toHaveProperty("currency");
    });

    it("should handle invalid amounts", () => {
      const result = textToBalances("invalid,100GNOT");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ amount: 100, currency: "GNOT" });
    });

    it("should handle amounts without currency", () => {
      const result = textToBalances("100");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ amount: 100, currency: "" });
    });
  });
});
