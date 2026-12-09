import {
  assertTransition,
  evaluateGate,
  paymentLifecycle,
  validateJournal,
  reversalOf,
  type Channel,
  type GateDecision,
  type GatedAction,
  type GateInput,
  type JournalLine,
  type Paise,
  type PaymentState,
  type ProductCategory,
  type ProductState,
} from "@ws/domain";
import type { Sql } from "./client.js";

// ───────────────────────── audit ─────────────────────────

export interface AuditEntry {
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  context?: Record<string, unknown>;
}

/** Call inside the same transaction as the change it records, so both commit or neither does. */
export async function appendAudit(tx: Sql, e: AuditEntry): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log (actor, action, target_type, target_id, before_state, after_state, context)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb)`,
    [e.actor, e.action, e.targetType, e.targetId, toJson(e.before), toJson(e.after), JSON.stringify(e.context ?? {})],
  );
}

function toJson(v: unknown): string | null {
  return v === undefined ? null : JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() : val));
}

// ───────────────────────── ledger ─────────────────────────

export interface PostJournalInput {
  journalType: string;
  description: string;
  referenceType: string;
  referenceId: string;
  postedBy: string;
  lines: (JournalLine & { customerId?: string })[];
}

/**
 * Posts a balanced journal. Idempotent per (referenceType, referenceId, journalType):
 * a second call for the same business event returns the existing journal id and posts nothing.
 */
export async function postJournal(tx: Sql, input: PostJournalInput): Promise<{ journalId: string; created: boolean }> {
  validateJournal(input.lines);
  const existing = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_journals
     WHERE reference_type = $1 AND reference_id = $2 AND journal_type = $3 AND reverses_journal_id IS NULL`,
    [input.referenceType, input.referenceId, input.journalType],
  );
  if (existing[0]) return { journalId: existing[0].id, created: false };

  const [journal] = await tx.query<{ id: string }>(
    `INSERT INTO ledger_journals (journal_type, description, reference_type, reference_id, posted_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.journalType, input.description, input.referenceType, input.referenceId, input.postedBy],
  );
  await insertLines(tx, journal!.id, input.lines);
  return { journalId: journal!.id, created: true };
}

/** Corrections never edit history: post the exact opposite journal, linked, with reason and approver. */
export async function reverseJournal(
  tx: Sql,
  // approvedBy: required for staff (enforced by the DB); absent for provider-driven reversals.
  args: { journalId: string; reason: string; postedBy: string; approvedBy?: string },
): Promise<string> {
  if (!args.reason.trim()) throw new Error("reversal requires a reason");
  const [orig] = await tx.query<{ journal_type: string; reference_type: string; reference_id: string }>(
    `SELECT journal_type, reference_type, reference_id FROM ledger_journals WHERE id = $1`,
    [args.journalId],
  );
  if (!orig) throw new Error(`journal ${args.journalId} not found`);
  const lines = await tx.query<{ account_code: string; direction: "debit" | "credit"; amount_paise: string | bigint; currency: "INR"; customer_id: string | null }>(
    `SELECT account_code, direction, amount_paise::text AS amount_paise, currency, customer_id FROM ledger_entries WHERE journal_id = $1 ORDER BY id`,
    [args.journalId],
  );
  const reversed = reversalOf(
    lines.map((l) => ({ accountCode: l.account_code, direction: l.direction, amount: BigInt(l.amount_paise), currency: l.currency })),
  ).map((l, i) => ({ ...l, customerId: lines[i]!.customer_id ?? undefined }));

  const [journal] = await tx.query<{ id: string }>(
    `INSERT INTO ledger_journals (journal_type, description, reference_type, reference_id, reverses_journal_id, reason, posted_by, approved_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [`${orig.journal_type}.reversal`, `Reversal of ${args.journalId}`, orig.reference_type, orig.reference_id, args.journalId, args.reason, args.postedBy, args.approvedBy ?? null],
  );
  await insertLines(tx, journal!.id, reversed);
  await appendAudit(tx, {
    actor: args.postedBy,
    action: "ledger.reverse",
    targetType: "ledger_journal",
    targetId: args.journalId,
    after: { reversalJournalId: journal!.id, reason: args.reason, approvedBy: args.approvedBy },
  });
  return journal!.id;
}

async function insertLines(tx: Sql, journalId: string, lines: (JournalLine & { customerId?: string | undefined })[]): Promise<void> {
  for (const l of lines) {
    await tx.query(
      `INSERT INTO ledger_entries (journal_id, account_code, direction, amount_paise, currency, customer_id)
       VALUES ($1, $2, $3, $4::bigint, $5, $6)`,
      [journalId, l.accountCode, l.direction, l.amount.toString(), l.currency, l.customerId ?? null],
    );
  }
}

/** Net balance (debits − credits) of an account, optionally for one customer. */
export async function accountBalance(tx: Sql, accountCode: string, customerId?: string): Promise<Paise> {
  const [row] = await tx.query<{ net: string }>(
    `SELECT COALESCE(sum(CASE WHEN direction = 'debit' THEN amount_paise ELSE -amount_paise END), 0)::text AS net
     FROM ledger_entries WHERE account_code = $1 AND ($2::uuid IS NULL OR customer_id = $2::uuid)`,
    [accountCode, customerId ?? null],
  );
  return BigInt(row!.net);
}

// ───────────────────────── product gate ─────────────────────────

/** Loads everything the gate needs, then evaluates. Use FOR SHARE so a concurrent suspension waits for this transaction. */
export async function checkProductGate(
  tx: Sql,
  productId: string,
  opts: { action: GatedAction; channel: Channel; now: Date; testMode?: boolean },
): Promise<GateDecision> {
  const [p] = await tx.query<{ id: string; category: ProductCategory; state: ProductState; partner_ready: boolean; legal_opinion_ref: string | null; is_complex: boolean }>(
    `SELECT id, category, state, partner_ready, legal_opinion_ref, is_complex FROM products WHERE id = $1 FOR SHARE`,
    [productId],
  );
  if (!p) return { allowed: false, reasons: ["product not found"] };
  if (p.is_complex && opts.action !== "payout") return { allowed: false, reasons: ["complex product not available to retail customers"] };

  const approvals = await tx.query<{
    channel: Channel; legal_review_ref: string; compliance_approved_by: string; partner_approval_ref: string;
    approved_at: Date | string; expires_at: Date | string | null; revoked_at: Date | string | null;
  }>(`SELECT channel, legal_review_ref, compliance_approved_by, partner_approval_ref, approved_at, expires_at, revoked_at
      FROM product_approvals WHERE product_id = $1`, [productId]);
  const kills = await tx.query<{ action: GatedAction }>(
    `SELECT action FROM kill_switches WHERE released_at IS NULL AND (product_id = $1 OR product_id IS NULL)`,
    [productId],
  );

  const input: GateInput = {
    product: { id: p.id, category: p.category, state: p.state, partnerReady: p.partner_ready, legalOpinionRef: p.legal_opinion_ref },
    approvals: approvals.map((a) => ({
      channel: a.channel,
      legalReviewRef: a.legal_review_ref,
      complianceApprovedBy: a.compliance_approved_by,
      partnerApprovalRef: a.partner_approval_ref,
      approvedAt: new Date(a.approved_at),
      expiresAt: a.expires_at ? new Date(a.expires_at) : null,
      revokedAt: a.revoked_at ? new Date(a.revoked_at) : null,
    })),
    killSwitches: new Set(kills.map((k) => k.action)),
  };
  return evaluateGate(input, opts);
}

// ───────────────────────── provider events & payments ─────────────────────────

export interface ProviderEventInput {
  provider: string;
  providerEventId: string;
  eventType: string;
  signatureValid: boolean;
  payload: unknown;
  providerTime: Date | null;
}

/** Stores the raw event. Returns duplicate=true (and does nothing else) if this provider event id was already received. */
export async function recordProviderEvent(tx: Sql, e: ProviderEventInput): Promise<{ id: string; duplicate: boolean }> {
  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO provider_events (provider, provider_event_id, event_type, signature_valid, payload, provider_time)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`,
    [e.provider, e.providerEventId, e.eventType, e.signatureValid, JSON.stringify(e.payload), e.providerTime],
  );
  if (inserted[0]) return { id: inserted[0].id, duplicate: false };
  const [existing] = await tx.query<{ id: string }>(
    `SELECT id FROM provider_events WHERE provider = $1 AND provider_event_id = $2`,
    [e.provider, e.providerEventId],
  );
  return { id: existing!.id, duplicate: true };
}

export async function markEventProcessed(tx: Sql, eventId: string, result: string): Promise<void> {
  await tx.query(`UPDATE provider_events SET processed_at = now(), processing_result = $2 WHERE id = $1 AND processed_at IS NULL`, [eventId, result]);
}

export interface VerifiedPaymentUpdate {
  provider: string;
  providerPaymentRef: string;
  newState: PaymentState;
  /** Amount reported by the provider; must equal our record. */
  amount: Paise;
  sourceEventId: string;
}

export type PaymentUpdateResult =
  | { outcome: "applied"; paymentId: string; from: PaymentState; to: PaymentState }
  | { outcome: "already_in_state"; paymentId: string }
  | { outcome: "rejected"; reason: string };

/**
 * Applies a payment state change that came from a VERIFIED provider event or status API.
 * Never call this from a browser redirect handler. On success, posts the ledger journal (idempotent).
 */
export async function applyVerifiedPaymentUpdate(tx: Sql, u: VerifiedPaymentUpdate): Promise<PaymentUpdateResult> {
  const [pay] = await tx.query<{ id: string; customer_id: string; state: PaymentState; amount_paise: string }>(
    `SELECT id, customer_id, state, amount_paise::text AS amount_paise FROM payments
     WHERE provider = $1 AND provider_payment_ref = $2 FOR UPDATE`,
    [u.provider, u.providerPaymentRef],
  );
  if (!pay) return { outcome: "rejected", reason: "unknown payment reference" };
  if (BigInt(pay.amount_paise) !== u.amount) return { outcome: "rejected", reason: "amount mismatch" };
  if (pay.state === u.newState) return { outcome: "already_in_state", paymentId: pay.id };

  try {
    assertTransition(paymentLifecycle, pay.state, u.newState);
  } catch (err) {
    return { outcome: "rejected", reason: (err as Error).message };
  }

  await tx.query(
    `UPDATE payments SET state = $2, verified_at = COALESCE(verified_at, now()) WHERE id = $1`,
    [pay.id, u.newState],
  );

  if (u.newState === "success") {
    await postJournal(tx, {
      journalType: "payment.received",
      description: "Customer payment confirmed by provider; held pending order execution",
      referenceType: "payment",
      referenceId: pay.id,
      postedBy: `provider:${u.provider}`,
      lines: [
        { accountCode: "GATEWAY_RECEIVABLE", direction: "debit", amount: u.amount, currency: "INR", customerId: pay.customer_id },
        { accountCode: "CUSTOMER_FUNDS_PAYABLE", direction: "credit", amount: u.amount, currency: "INR", customerId: pay.customer_id },
      ],
    });
  }

  if (u.newState === "reversed") {
    const [received] = await tx.query<{ id: string }>(
      `SELECT id FROM ledger_journals
       WHERE reference_type = 'payment' AND reference_id = $1 AND journal_type = 'payment.received' AND reverses_journal_id IS NULL`,
      [pay.id],
    );
    if (received) {
      await reverseJournal(tx, { journalId: received.id, reason: `provider reversal, event ${u.sourceEventId}`, postedBy: `provider:${u.provider}` });
    }
  }

  await appendAudit(tx, {
    actor: `provider:${u.provider}`,
    action: "payment.state_change",
    targetType: "payment",
    targetId: pay.id,
    before: { state: pay.state },
    after: { state: u.newState },
    context: { providerEventId: u.sourceEventId },
  });
  return { outcome: "applied", paymentId: pay.id, from: pay.state, to: u.newState };
}
