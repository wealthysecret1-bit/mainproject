import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  assertDifferentActors,
  assertTransition,
  evaluateGate,
  findBannedClaims,
  fixedRateIllustration,
  formatINR,
  formatIST,
  hasPermission,
  InvalidTransitionError,
  isTimestampWithinTolerance,
  maskAccountNumber,
  maskPan,
  marketScenarioIllustration,
  orderLifecycle,
  paymentLifecycle,
  payoutLifecycle,
  quoteFreshness,
  recurringContributionIllustration,
  reversalOf,
  rupeesToPaise,
  SeparationOfDutiesError,
  UnbalancedJournalError,
  validateJournal,
  verifyHmacSha256,
  type GateApproval,
  type GateInput,
} from "../src/index.js";

const NOW = new Date("2026-12-09T06:00:00Z");

describe("money", () => {
  it("parses rupees to paise exactly", () => {
    expect(rupeesToPaise("1234.5")).toBe(123450n);
    expect(rupeesToPaise("0.01")).toBe(1n);
    expect(rupeesToPaise("100")).toBe(10000n);
  });
  it("rejects negatives, >2 decimals and junk", () => {
    for (const bad of ["-1", "1.234", "abc", "", "1e5"]) expect(() => rupeesToPaise(bad)).toThrow();
  });
  it("formats with Indian grouping", () => {
    expect(formatINR(12345678n)).toBe("₹1,23,456.78");
    expect(formatINR(99n)).toBe("₹0.99");
    expect(formatINR(-150000n)).toBe("-₹1,500.00");
  });
});

describe("state machines", () => {
  it("payment cannot jump from initiated to success (no redirect-only success)", () => {
    expect(() => assertTransition(paymentLifecycle, "initiated", "success")).toThrow(InvalidTransitionError);
    expect(() => assertTransition(paymentLifecycle, "pending", "success")).not.toThrow();
  });
  it("order cannot execute before payment is confirmed and partner accepts", () => {
    expect(() => assertTransition(orderLifecycle, "created", "executed")).toThrow(InvalidTransitionError);
    expect(() => assertTransition(orderLifecycle, "payment_confirmed", "submitted_to_partner")).toThrow(InvalidTransitionError);
  });
  it("payout must pass maker review and checker approval before processing", () => {
    expect(() => assertTransition(payoutLifecycle, "submitted", "processing")).toThrow(InvalidTransitionError);
    expect(() => assertTransition(payoutLifecycle, "eligibility_check", "approved")).toThrow(InvalidTransitionError);
  });
  it("terminal states have no exits", () => {
    expect(() => assertTransition(paymentLifecycle, "failed", "success")).toThrow(InvalidTransitionError);
  });
});

function approval(overrides: Partial<GateApproval> = {}): GateApproval {
  return {
    channel: "one_time",
    legalReviewRef: "LEGAL-1",
    complianceApprovedBy: "staff-compliance",
    partnerApprovalRef: "PARTNER-1",
    approvedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-12-01T00:00:00Z"),
    revokedAt: null,
    ...overrides,
  };
}

function gateInput(overrides: Partial<GateInput["product"]> = {}, approvals = [approval()], kills: string[] = []): GateInput {
  return {
    product: { id: "p1", category: "etf", state: "approved_for_launch", partnerReady: true, legalOpinionRef: null, ...overrides },
    approvals,
    killSwitches: new Set(kills) as GateInput["killSwitches"],
  };
}

describe("product gate", () => {
  const opts = { action: "transact" as const, channel: "one_time" as const, now: NOW };

  it("allows a fully approved, launched, partner-ready product", () => {
    expect(evaluateGate(gateInput(), opts)).toEqual({ allowed: true });
  });
  it("blocks draft products", () => {
    expect(evaluateGate(gateInput({ state: "draft" }), opts).allowed).toBe(false);
  });
  it("blocks testing products outside test mode, allows in test mode", () => {
    expect(evaluateGate(gateInput({ state: "approved_for_testing" }), opts).allowed).toBe(false);
    expect(evaluateGate(gateInput({ state: "approved_for_testing" }), { ...opts, testMode: true }).allowed).toBe(true);
  });
  it("blocks expired and revoked approvals", () => {
    expect(evaluateGate(gateInput({}, [approval({ expiresAt: new Date("2026-12-08T00:00:00Z") })]), opts).allowed).toBe(false);
    expect(evaluateGate(gateInput({}, [approval({ revokedAt: new Date("2026-12-05T00:00:00Z") })]), opts).allowed).toBe(false);
  });
  it("approval for one channel does not approve another", () => {
    expect(evaluateGate(gateInput(), { ...opts, channel: "mandate_daily" }).allowed).toBe(false);
  });
  it("blocks when partner not ready or approval incomplete", () => {
    expect(evaluateGate(gateInput({ partnerReady: false }), opts).allowed).toBe(false);
    expect(evaluateGate(gateInput({}, [approval({ complianceApprovedBy: null })]), opts).allowed).toBe(false);
  });
  it("kill switch blocks the targeted action only", () => {
    const input = gateInput({}, [approval()], ["onboard"]);
    expect(evaluateGate(input, { ...opts, action: "onboard" }).allowed).toBe(false);
    expect(evaluateGate(input, opts).allowed).toBe(true);
  });
  it("1% monthly plan is blocked without a written legal opinion even if everything else is approved", () => {
    const d = evaluateGate(gateInput({ category: "fixed_return_plan" }), opts);
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reasons.join(" ")).toMatch(/legal opinion/);
  });
  it("suspended product blocks new orders but still allows payouts (servicing)", () => {
    const input = gateInput({ state: "suspended" });
    expect(evaluateGate(input, opts).allowed).toBe(false);
    expect(evaluateGate(input, { ...opts, action: "payout" }).allowed).toBe(true);
  });
  it("stale quote detection", () => {
    expect(quoteFreshness(new Date(NOW.getTime() - 30_000), NOW, 60)).toBe("fresh");
    expect(quoteFreshness(new Date(NOW.getTime() - 120_000), NOW, 60)).toBe("stale");
    expect(quoteFreshness(new Date(NOW.getTime() + 5_000), NOW, 60)).toBe("stale");
  });
});

describe("ledger", () => {
  const balanced = [
    { accountCode: "A", direction: "debit" as const, amount: 1000n, currency: "INR" as const },
    { accountCode: "B", direction: "credit" as const, amount: 1000n, currency: "INR" as const },
  ];
  it("accepts balanced journals", () => {
    expect(() => validateJournal(balanced)).not.toThrow();
  });
  it("rejects unbalanced, single-line and non-positive journals", () => {
    expect(() => validateJournal([balanced[0]!, { ...balanced[1]!, amount: 999n }])).toThrow(UnbalancedJournalError);
    expect(() => validateJournal([balanced[0]!])).toThrow(UnbalancedJournalError);
    expect(() => validateJournal([{ ...balanced[0]!, amount: 0n }, { ...balanced[1]!, amount: 0n }])).toThrow(UnbalancedJournalError);
  });
  it("reversal swaps directions and stays balanced", () => {
    const r = reversalOf(balanced);
    expect(r.map((l) => l.direction)).toEqual(["credit", "debit"]);
    expect(() => validateJournal(r)).not.toThrow();
  });
});

describe("webhook verification", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1"}';
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  it("accepts valid and rejects tampered or malformed signatures", () => {
    expect(verifyHmacSha256(body, sig, secret)).toBe(true);
    expect(verifyHmacSha256(body + " ", sig, secret)).toBe(false);
    expect(verifyHmacSha256(body, "zz", secret)).toBe(false);
    expect(verifyHmacSha256(body, sig.slice(0, 10), secret)).toBe(false);
  });
  it("refuses to run without a secret", () => {
    expect(() => verifyHmacSha256(body, sig, "")).toThrow();
  });
  it("timestamp tolerance", () => {
    expect(isTimestampWithinTolerance(new Date(NOW.getTime() - 200_000), NOW, 300)).toBe(true);
    expect(isTimestampWithinTolerance(new Date(NOW.getTime() - 400_000), NOW, 300)).toBe(false);
  });
});

describe("access control", () => {
  it("field agents cannot verify collections, approve payouts or approve products", () => {
    for (const p of ["offline_collection.verify", "payout.approve", "product.approve_compliance", "calculator.configure_assumptions"] as const) {
      expect(hasPermission(["field_agent"], p)).toBe(false);
    }
  });
  it("product admin cannot approve compliance", () => {
    expect(hasPermission(["product_admin"], "product.approve_compliance")).toBe(false);
  });
  it("maker cannot be checker", () => {
    expect(() => assertDifferentActors("u1", "u1", "payout approval")).toThrow(SeparationOfDutiesError);
    expect(() => assertDifferentActors("u1", "u2", "payout approval")).not.toThrow();
  });
});

describe("disclosure helpers", () => {
  it("flags banned claims in English and Hindi", () => {
    expect(findBannedClaims("Guaranteed 1% monthly, risk-free!")).toEqual(["Guaranteed", "risk-free"]);
    expect(findBannedClaims("100% गारंटी")).toEqual(["गारंटी"]);
    expect(findBannedClaims("Prices can go down as well as up.")).toEqual([]);
  });
  it("masks bank and PAN", () => {
    expect(maskAccountNumber("123456789012")).toBe("XXXXXXXX9012");
    expect(maskPan("abcde1234f")).toBe("XXXXXX234F");
  });
  it("formats IST", () => {
    expect(formatIST(new Date("2026-12-09T00:00:00Z"))).toMatch(/5:30\s?am IST$/i);
  });
});

describe("calculators", () => {
  it("simple interest: 1,00,000 × 1% × 12 = 12,000", () => {
    const r = fixedRateIllustration({ principal: 10_000_000n, monthlyRate: "0.01", months: 12, method: "simple" }, NOW);
    expect(r.outputs.totalInterest).toBe(1_200_000n);
    expect(r.outputs.maturityValue).toBe(11_200_000n);
  });
  it("monthly compounding: 1,00,000 × 1.01^12 = 1,12,682.50", () => {
    const r = fixedRateIllustration({ principal: 10_000_000n, monthlyRate: "0.01", months: 12, method: "compound_monthly" }, NOW);
    expect(r.outputs.maturityValue).toBe(11_268_250n);
  });
  it("fixed-rate output always says the plan is not available", () => {
    const r = fixedRateIllustration({ principal: 100n, monthlyRate: "0.01", months: 1, method: "simple" }, NOW);
    expect(r.labels.join(" ")).toMatch(/not available/);
  });
  it("is reproducible", () => {
    const i = { contribution: 50_000n, frequency: "monthly" as const, periods: 24, assumedAnnualRate: "0.08", timing: "end" as const };
    expect(recurringContributionIllustration(i, NOW)).toEqual(recurringContributionIllustration(i, NOW));
  });
  it("recurring contribution: zero rate equals total contributions; beginning > end", () => {
    const base = { contribution: 10_000n, frequency: "weekly" as const, periods: 52, assumedAnnualRate: "0", timing: "end" as const };
    expect(recurringContributionIllustration(base, NOW).outputs.estimatedValue).toBe(520_000n);
    const end = recurringContributionIllustration({ ...base, assumedAnnualRate: "0.1" }, NOW).outputs.estimatedValue;
    const begin = recurringContributionIllustration({ ...base, assumedAnnualRate: "0.1", timing: "beginning" }, NOW).outputs.estimatedValue;
    expect(begin > end).toBe(true);
  });
  it("market scenarios: negative < flat <= positive and carry market-risk label", () => {
    const r = marketScenarioIllustration(
      { lumpSum: 1_000_000n, monthlyContribution: 100_000n, months: 36, annualRates: { negative: "-0.1", flat: "0", positive: "0.12" } },
      NOW,
    );
    expect(r.outputs.flat).toBe(r.outputs.totalInvested);
    expect(r.outputs.negative < r.outputs.flat && r.outputs.flat < r.outputs.positive).toBe(true);
    expect(r.labels.join(" ")).toMatch(/fall in value/);
  });
  it("market scenarios require a genuinely negative case", () => {
    expect(() =>
      marketScenarioIllustration({ lumpSum: 100n, monthlyContribution: 0n, months: 12, annualRates: { negative: "0", flat: "0", positive: "0.1" } }, NOW),
    ).toThrow();
  });
  it("rejects bad inputs", () => {
    expect(() => fixedRateIllustration({ principal: 0n, monthlyRate: "0.01", months: 12, method: "simple" }, NOW)).toThrow();
    expect(() => fixedRateIllustration({ principal: 100n, monthlyRate: "abc", months: 12, method: "simple" }, NOW)).toThrow();
    expect(() => fixedRateIllustration({ principal: 100n, monthlyRate: "0.01", months: 0, method: "simple" }, NOW)).toThrow();
  });
});
