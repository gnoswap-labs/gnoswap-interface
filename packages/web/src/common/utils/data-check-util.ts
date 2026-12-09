/**
 * Type name constants for ECMAScript built-in types
 */
const TYPE_NAMES = {
  String: "String",
  Number: "Number",
  Boolean: "Boolean",
  Array: "Array",
  Object: "Object",
  Null: "Null",
  Undefined: "Undefined",
  Function: "Function",
  Date: "Date",
  RegExp: "RegExp",
} as const satisfies Readonly<Record<string, string>>;

type TypeName = (typeof TYPE_NAMES)[keyof typeof TYPE_NAMES];

/**
 * Gets the precise type name of a value using Object.prototype.toString
 * @param target - The value to check
 * @returns The type name as a string (e.g., "String", "Number", "Array")
 * @example
 * getType("hello") // returns "String"
 * getType(123) // returns "Number"
 * getType([]) // returns "Array"
 */
const getType = (target: unknown): TypeName => {
  const typeString = Object.prototype.toString.call(target);
  const match = typeString.match(/\[object (\w+)\]/);
  return (match?.[1] || "Unknown") as TypeName;
};

/**
 * Type guard that checks if a value is not null or undefined
 * @param target - The value to check
 * @returns true if the value is neither null nor undefined
 * @example
 * const value: string | null = getValue();
 * if (isNotNullOrUndefined(value)) {
 *   // value is now typed as string
 *   console.log(value.length);
 * }
 */
const isNotNullOrUndefined = <T>(target: T | null | undefined): target is T => {
  return target !== null && target !== undefined;
};

/**
 * Type guard that checks if a value is a non-null string
 * @param value - The value to check
 * @returns true if the value is a string and not null/undefined
 * @example
 * if (isNotNullString(value)) {
 *   // value is now typed as string
 *   console.log(value.toUpperCase());
 * }
 */
export const isNotNullString = (value: unknown): value is string => {
  return getType(value) === TYPE_NAMES.String && isNotNullOrUndefined(value);
};

/**
 * Type guard that checks if a value is an array
 * @param value - The value to check
 * @returns true if the value is an array, false otherwise
 * @example
 * isArray([1, 2, 3]) // returns true
 * isArray("hello") // returns false
 * isArray({ key: "value" }) // returns false
 * isArray(null) // returns false
 */
export const isArray = (value: unknown): value is unknown[] => {
  return getType(value) === TYPE_NAMES.Array;
};

/**
 * Decimal separator types used in number formatting
 */
enum DecimalSeparator {
  DOT = ".",
  COMMA = ",",
}

/**
 * Result of amount validation containing detailed parsing information
 */
interface AmountValidationResult {
  isValid: boolean;
  separator?: DecimalSeparator;
  integerPart?: string;
  decimalPart?: string;
}

/**
 * Validates and parses an amount string with support for both dot and comma separators
 * @param str - The amount string to validate
 * @returns Validation result with parsed components
 * @example
 * validateAmount("123.45") // returns { isValid: true, separator: ".", integerPart: "123", decimalPart: "45" }
 * validateAmount("123,45") // returns { isValid: true, separator: ",", integerPart: "123", decimalPart: "45" }
 * validateAmount("abc") // returns { isValid: false }
 */
const validateAmount = (str: string): AmountValidationResult => {
  const dotRegex = /^(\d+)(\.(\d*))?$/;
  const commaRegex = /^(\d+)(,(\d*))?$/;

  const dotMatch = str.match(dotRegex);
  if (dotMatch) {
    return {
      isValid: true,
      separator: DecimalSeparator.DOT,
      integerPart: dotMatch[1],
      decimalPart: dotMatch[3],
    };
  }

  const commaMatch = str.match(commaRegex);
  if (commaMatch) {
    return {
      isValid: true,
      separator: DecimalSeparator.COMMA,
      integerPart: commaMatch[1],
      decimalPart: commaMatch[3],
    };
  }

  return { isValid: false };
};

/**
 * Checks if a string represents a valid amount (number with optional decimal)
 * @param str - The string to check
 * @returns true if the string is a valid amount format
 * @example
 * isAmount("123.45") // returns true
 * isAmount("123,45") // returns true
 * isAmount("abc") // returns false
 */
export const isAmount = (str: string): boolean => {
  return validateAmount(str).isValid;
};
