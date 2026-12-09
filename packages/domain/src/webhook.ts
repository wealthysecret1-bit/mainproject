import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook authenticity helpers (PRD FR-009, §8, §13).
 * Each provider adapter builds its own signed payload (formats differ per provider) and calls these.
 * Replay/duplicate protection is enforced by the unique (provider, provider_event_id) constraint in the DB.
 */
export function verifyHmacSha256(signedPayload: string | Buffer, signatureHex: string, secret: string): boolean {
  if (!secret) throw new Error("webhook secret is not configured");
  if (!/^[0-9a-f]+$/i.test(signatureHex)) return false;
  const expected = createHmac("sha256", secret).update(signedPayload).digest();
  const given = Buffer.from(signatureHex, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Rejects events whose provider timestamp is too old or too far in the future. */
export function isTimestampWithinTolerance(eventTime: Date, now: Date, toleranceSeconds: number): boolean {
  return Math.abs(now.getTime() - eventTime.getTime()) <= toleranceSeconds * 1000;
}
