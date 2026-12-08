export const roundDownDecimalNumber = (digits: number) => new RegExp("^-?\\d+(?:.\\d{0," + (digits || -1) + "})?");
