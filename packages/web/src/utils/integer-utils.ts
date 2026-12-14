/** Converts a non-negative integer to its decimal representation without accepting rounded numbers. */
export function toIntegerString(value: string | number | bigint, name: string): string {
  if (typeof value === "number" && (!Number.isSafeInteger(value) || value < 0)) {
    throw new RangeError(`${name} must be a safe non-negative integer`);
  }
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new RangeError(`${name} must be a non-negative integer`);
  }
  return BigInt(text).toString();
}

/** Adapts an exact integer to a number-only external API, rejecting precision loss. */
export function toSafeInteger(value: string | number | bigint, name: string): number {
  const integer = BigInt(toIntegerString(value, name));
  if (integer > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`${name} exceeds the safe integer range supported by the wallet`);
  }
  return Number(integer);
}

export function toPositiveSafeInteger(value: string | number | bigint | undefined, name: string): number {
  const integer = value === undefined || value === "" ? 0 : toSafeInteger(value, name);
  if (integer === 0) throw new RangeError(`${name} must be a positive amount`);
  return integer;
}
