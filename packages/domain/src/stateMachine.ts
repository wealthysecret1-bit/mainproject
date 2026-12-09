/**
 * Workflow state machines (PRD Appendix C, §5.2, §21.1, §26, §30, §32).
 * Every financial state change must go through assertTransition so illegal jumps
 * (e.g. payment "initiated" -> "settled") are impossible.
 */
export interface StateMachine<S extends string> {
  readonly name: string;
  readonly initial: S;
  readonly transitions: { readonly [K in S]: readonly S[] };
}

export class InvalidTransitionError extends Error {
  constructor(machine: string, from: string, to: string) {
    super(`${machine}: illegal transition ${from} -> ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function canTransition<S extends string>(m: StateMachine<S>, from: S, to: S): boolean {
  return m.transitions[from].includes(to);
}

export function assertTransition<S extends string>(m: StateMachine<S>, from: S, to: S): void {
  if (!canTransition(m, from, to)) throw new InvalidTransitionError(m.name, from, to);
}

export function isTerminal<S extends string>(m: StateMachine<S>, state: S): boolean {
  return m.transitions[state].length === 0;
}

function machine<const S extends string>(
  name: string,
  initial: S,
  transitions: { readonly [K in S]: readonly S[] },
): StateMachine<S> {
  return { name, initial, transitions };
}

export const productLifecycle = machine("product", "draft", {
  draft: ["legal_review", "retired"],
  legal_review: ["partner_review", "draft"],
  partner_review: ["approved_for_testing", "draft"],
  approved_for_testing: ["approved_for_launch", "suspended", "draft"],
  approved_for_launch: ["suspended", "retired"],
  suspended: ["approved_for_launch", "retired"],
  retired: [],
});
export type ProductState = keyof typeof productLifecycle.transitions;

export const paymentLifecycle = machine("payment", "initiated", {
  initiated: ["awaiting_authorisation", "pending", "failed", "expired"],
  awaiting_authorisation: ["pending", "failed", "expired"],
  pending: ["success", "failed", "expired"],
  success: ["settled", "reversed"],
  settled: ["reversed"],
  failed: [],
  expired: [],
  reversed: [],
});
export type PaymentState = keyof typeof paymentLifecycle.transitions;

export const orderLifecycle = machine("order", "created", {
  created: ["payment_confirmed", "cancelled", "expired"],
  payment_confirmed: ["eligibility_check"],
  eligibility_check: ["submitted_to_partner", "rejected"],
  submitted_to_partner: ["accepted", "rejected", "expired"],
  accepted: ["partially_filled", "executed", "cancelled", "expired"],
  partially_filled: ["executed", "cancelled", "expired"],
  executed: ["settlement_pending"],
  settlement_pending: ["settled"],
  settled: [],
  rejected: [],
  cancelled: [],
  expired: [],
});
export type OrderState = keyof typeof orderLifecycle.transitions;

export const mandateLifecycle = machine("mandate", "created", {
  created: ["awaiting_authorisation"],
  awaiting_authorisation: ["active", "failed", "expired"],
  active: ["paused", "revoked", "expired"],
  paused: ["active", "revoked", "expired"],
  revoked: [],
  expired: [],
  failed: [],
});
export type MandateState = keyof typeof mandateLifecycle.transitions;

export const offlineTransferLifecycle = machine("offline_transfer", "entered", {
  entered: ["pending_verification"],
  pending_verification: ["matched", "rejected"],
  matched: ["accepted", "rejected"],
  accepted: ["reconciled"],
  reconciled: [],
  rejected: [],
});
export type OfflineTransferState = keyof typeof offlineTransferLifecycle.transitions;

/** submitted = requested, eligibility_check = checks, under_review = maker review, approved = checker approval. */
export const payoutLifecycle = machine("payout", "draft", {
  draft: ["submitted", "cancelled"],
  submitted: ["eligibility_check", "cancelled"],
  eligibility_check: ["under_review", "rejected"],
  under_review: ["approved", "rejected"],
  approved: ["processing"],
  processing: ["paid", "partially_paid", "failed"],
  partially_paid: ["paid", "failed"],
  paid: ["reversed"],
  rejected: [],
  cancelled: [],
  failed: [],
  reversed: [],
});
export type PayoutState = keyof typeof payoutLifecycle.transitions;

export const kycLifecycle = machine("kyc", "not_started", {
  not_started: ["in_progress"],
  in_progress: ["action_required", "approved", "rejected"],
  action_required: ["in_progress", "rejected", "expired"],
  approved: ["expired"],
  rejected: ["in_progress"],
  expired: ["in_progress"],
});
export type KycState = keyof typeof kycLifecycle.transitions;

export const bankVerificationLifecycle = machine("bank_verification", "not_started", {
  not_started: ["pending"],
  pending: ["verified", "name_mismatch", "invalid_account", "provider_unavailable", "manual_review"],
  provider_unavailable: ["pending"],
  name_mismatch: ["manual_review"],
  manual_review: ["verified", "invalid_account"],
  verified: [],
  invalid_account: [],
});
export type BankVerificationState = keyof typeof bankVerificationLifecycle.transitions;

export const ticketLifecycle = machine("support_ticket", "open", {
  open: ["assigned", "resolved"],
  assigned: ["waiting_for_customer", "waiting_for_partner", "escalated", "resolved"],
  waiting_for_customer: ["assigned", "resolved"],
  waiting_for_partner: ["assigned", "escalated", "resolved"],
  escalated: ["assigned", "resolved"],
  resolved: ["reopened", "closed"],
  reopened: ["assigned", "resolved"],
  closed: [],
});
export type TicketState = keyof typeof ticketLifecycle.transitions;
