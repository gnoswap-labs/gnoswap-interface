import { amountEmptyNumberInit } from "@common/values";

/**
 * Result of parsing an amount text string
 */
interface ParsedAmount {
  readonly amount: number;
  readonly currency: string;
}

/**
 * Parses amount text into amount and currency components
 * @param text - The text to parse (e.g., "100 GNOT")
 * @returns Parsed amount with currency or null if invalid
 */
const parseAmountText = (text: string): ParsedAmount | null => {
  const trimmedText = text.trim().replace(/"/g, "");
  const matches = trimmedText.match(/([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z]+)?/);

  if (!matches) {
    return null;
  }

  const [, amountStr, currency = ""] = matches;
  const amount = parseFloat(amountStr);

  if (isNaN(amount)) {
    return null;
  }

  return { amount, currency };
};

/**
 * Parses balance text string into array of amounts
 * @param balancesText - Comma-separated balance text (e.g., "100 GNOT, 50 ATOM")
 * @returns Array of parsed amounts
 * @example
 * textToBalances("100 GNOT, 50 ATOM")
 * // returns [{ amount: 100, currency: "GNOT" }, { amount: 50, currency: "ATOM" }]
 */
export const textToBalances = (balancesText: string): ParsedAmount[] => {
  if (!balancesText.trim()) {
    return [amountEmptyNumberInit];
  }

  const balanceTexts = balancesText.split(",");
  const balances = balanceTexts.map(parseAmountText).filter((balance): balance is ParsedAmount => balance !== null);

  return balances.length > 0 ? balances : [amountEmptyNumberInit];
};
