import type { ProductState } from "./stateMachine.js";

/**
 * Server-side product launch gate (PRD FR-005, FR-019, §32, §48).
 * Single source of truth for "may this action happen on this product via this channel right now?".
 * Default answer is NO: every requirement must be positively satisfied.
 */

export const PRODUCT_CATEGORIES = [
  "digital_gold",
  "digital_silver",
  "etf",
  "bond",
  "precious_metal",
  "fixed_return_plan",
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const CHANNELS = [
  "one_time",
  "mandate_daily",
  "mandate_weekly",
  "mandate_monthly",
  "offline_bank_transfer",
  "company_qr_pos",
  "cash",
] as const;
export type Channel = (typeof CHANNELS)[number];

/** Kill-switch scopes (PRD §32): each can be suspended independently. */
export const GATED_ACTIONS = ["onboard", "contribute", "transact", "payout"] as const;
export type GatedAction = (typeof GATED_ACTIONS)[number];

export interface GateProduct {
  id: string;
  category: ProductCategory;
  state: ProductState;
  partnerReady: boolean;
  /** Written legal opinion reference. Mandatory for fixed_return_plan (the "1% monthly plan"). */
  legalOpinionRef: string | null;
}

export interface GateApproval {
  channel: Channel;
  legalReviewRef: string | null;
  complianceApprovedBy: string | null;
  partnerApprovalRef: string | null;
  approvedAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

export interface GateInput {
  product: GateProduct;
  approvals: readonly GateApproval[];
  /** Actions currently suspended by an engaged kill switch. */
  killSwitches: ReadonlySet<GatedAction>;
}

export interface GateOptions {
  action: GatedAction;
  channel: Channel;
  now: Date;
  /** Non-production only: allows products in approved_for_testing. */
  testMode?: boolean;
}

export type GateDecision = { allowed: true } | { allowed: false; reasons: string[] };

/** States in which existing holders can still be serviced (redemptions/payouts) after new business stops. */
const SERVICING_STATES: ReadonlySet<ProductState> = new Set(["approved_for_launch", "suspended", "retired"]);

export function isApprovalActive(a: GateApproval, now: Date): boolean {
  return (
    a.legalReviewRef !== null &&
    a.complianceApprovedBy !== null &&
    a.partnerApprovalRef !== null &&
    a.revokedAt === null &&
    a.approvedAt.getTime() <= now.getTime() &&
    (a.expiresAt === null || a.expiresAt.getTime() > now.getTime())
  );
}

export function evaluateGate(input: GateInput, opts: GateOptions): GateDecision {
  const { product, approvals, killSwitches } = input;
  const reasons: string[] = [];

  if (opts.action === "payout") {
    if (!SERVICING_STATES.has(product.state)) reasons.push(`product state ${product.state} does not permit payouts`);
  } else {
    const launchable = product.state === "approved_for_launch" || (opts.testMode === true && product.state === "approved_for_testing");
    if (!launchable) reasons.push(`product state ${product.state} does not permit ${opts.action}`);
  }

  if (!product.partnerReady) reasons.push("partner not ready");

  if (product.category === "fixed_return_plan" && product.legalOpinionRef === null) {
    reasons.push("fixed-return plan requires a recorded written legal opinion");
  }

  if (!approvals.some((a) => a.channel === opts.channel && isApprovalActive(a, opts.now))) {
    reasons.push(`no active compliance/legal/partner approval for channel ${opts.channel}`);
  }

  if (killSwitches.has(opts.action)) reasons.push(`kill switch engaged for ${opts.action}`);

  return reasons.length === 0 ? { allowed: true } : { allowed: false, reasons };
}

export type QuoteFreshness = "fresh" | "stale";

/** Orders must be blocked when the quote fails the freshness rule (PRD §19, §44). */
export function quoteFreshness(observedAt: Date, now: Date, maxAgeSeconds: number): QuoteFreshness {
  const ageMs = now.getTime() - observedAt.getTime();
  return ageMs >= 0 && ageMs <= maxAgeSeconds * 1000 ? "fresh" : "stale";
}
