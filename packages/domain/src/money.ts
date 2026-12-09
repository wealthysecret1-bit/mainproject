/**
 * Money is always an integer number of paise (1 INR = 100 paise), held as bigint.
 * Never use floating point for money.
 */
export type Paise = bigint;

export const CURRENCY = "INR" as const;
export type Currency = typeof CURRENCY;

const RUPEE_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/** Parse a decimal rupee string ("1234.5") into paise. Rejects negatives, >2 decimals and junk. */
export function rupeesToPaise(rupees: string): Paise {
  const match = RUPEE_PATTERN.exec(rupees.trim());
  if (!match) throw new RangeError(`Invalid rupee amount: "${rupees}"`);
  const whole = BigInt(match[1]!);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0"));
  return whole * 100n + fraction;
}

/** Format paise as an Indian-grouped rupee string, e.g. 12345678n -> "₹1,23,456.78". */
export function formatINR(paise: Paise): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const whole = (abs / 100n).toString();
  const fraction = (abs % 100n).toString().padStart(2, "0");
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return `${negative ? "-" : ""}₹${grouped}.${fraction}`;
}
