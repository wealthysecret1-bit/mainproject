import { isTimestampWithinTolerance, verifyHmacSha256, type PaymentState } from "@ws/domain";
import type { ProviderEventInput, VerifiedPaymentUpdate } from "@ws/db";
import { z } from "zod";

/**
 * One adapter per payment provider. Each knows its own signature scheme and payload shape,
 * and translates a verified event into our provider-neutral types. Real providers (e.g. Razorpay, Cashfree)
 * are added as new adapters once the gateway is chosen and has approved the business model.
 */
export type ParsedWebhook =
  | { ok: false; status: 400 | 401; reason: string }
  | { ok: true; event: ProviderEventInput; update: Omit<VerifiedPaymentUpdate, "sourceEventId"> | null };

export interface PaymentWebhookAdapter {
  provider: string;
  parse(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, now: Date): ParsedWebhook;
}

const sandboxPayload = z.object({
  id: z.string().min(1).max(100),
  type: z.string().min(1).max(100),
  created_at: z.string().datetime(),
  data: z.object({
    payment_ref: z.string().min(1).max(100),
    amount_paise: z.string().regex(/^[1-9][0-9]{0,15}$/),
    status: z.enum(["authorisation_pending", "pending", "captured", "failed", "expired", "settled", "reversed"]),
  }),
});

const SANDBOX_STATUS: Record<z.infer<typeof sandboxPayload>["data"]["status"], PaymentState> = {
  authorisation_pending: "awaiting_authorisation",
  pending: "pending",
  captured: "success",
  failed: "failed",
  expired: "expired",
  settled: "settled",
  reversed: "reversed",
};

/**
 * Sandbox provider used for development and end-to-end tests.
 * Signature: hex HMAC-SHA256 over `${x-sandbox-timestamp}.${rawBody}`.
 */
export function sandboxPaymentAdapter(secret: string, toleranceSeconds: number): PaymentWebhookAdapter {
  return {
    provider: "sandbox",
    parse(rawBody, headers, now) {
      const sig = header(headers, "x-sandbox-signature");
      const ts = header(headers, "x-sandbox-timestamp");
      if (!sig || !ts || !/^[0-9]{9,11}$/.test(ts)) return { ok: false, status: 401, reason: "missing signature headers" };
      if (!verifyHmacSha256(`${ts}.${rawBody.toString("utf8")}`, sig, secret)) return { ok: false, status: 401, reason: "invalid signature" };
      if (!isTimestampWithinTolerance(new Date(Number(ts) * 1000), now, toleranceSeconds)) {
        return { ok: false, status: 401, reason: "timestamp outside tolerance (possible replay)" };
      }

      let json: unknown;
      try {
        json = JSON.parse(rawBody.toString("utf8"));
      } catch {
        return { ok: false, status: 400, reason: "malformed JSON" };
      }
      const parsed = sandboxPayload.safeParse(json);
      if (!parsed.success) return { ok: false, status: 400, reason: "unexpected payload shape" };
      const p = parsed.data;

      return {
        ok: true,
        event: { provider: "sandbox", providerEventId: p.id, eventType: p.type, signatureValid: true, payload: p, providerTime: new Date(p.created_at) },
        update: p.type.startsWith("payment.")
          ? { provider: "sandbox", providerPaymentRef: p.data.payment_ref, newState: SANDBOX_STATUS[p.data.status], amount: BigInt(p.data.amount_paise) }
          : null,
      };
    },
  };
}

function header(h: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const v = h[name];
  return Array.isArray(v) ? v[0] : v;
}
