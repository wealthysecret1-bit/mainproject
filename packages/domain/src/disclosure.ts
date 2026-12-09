/**
 * Customer-facing text safeguards (PRD Appendix B, §19, §32, FR-023).
 */

const BANNED_CLAIMS: readonly RegExp[] = [
  /\bguarantee(d|s)?\b/i,
  /\bassured\b/i,
  /\brisk[\s-]?free\b/i,
  /\balways\s+grows?\b/i,
  /\bno\s+risk\b/i,
  /\bsure[\s-]?shot\b/i,
  /गारंटी/,
  /निश्चित\s*रिटर्न/,
  /जोखिम\s*मुक्त/,
];

/** Returns the banned claims found in customer-facing copy. Empty array = passes this check (still needs compliance review). */
export function findBannedClaims(text: string): string[] {
  const found: string[] = [];
  for (const pattern of BANNED_CLAIMS) {
    const m = pattern.exec(text);
    if (m) found.push(m[0]);
  }
  return found;
}

/** "123456789012" -> "XXXXXXXX9012". Never show full bank account numbers. */
export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s/g, "");
  if (digits.length <= 4) return "X".repeat(digits.length);
  return "X".repeat(digits.length - 4) + digits.slice(-4);
}

/** "ABCDE1234F" -> "XXXXXX234F". */
export function maskPan(pan: string): string {
  const p = pan.trim().toUpperCase();
  return p.length <= 4 ? "X".repeat(p.length) : "X".repeat(p.length - 4) + p.slice(-4);
}

const IST_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});

/** Store UTC, display IST (PRD §9.1). */
export function formatIST(date: Date): string {
  return `${IST_FORMAT.format(date)} IST`;
}
