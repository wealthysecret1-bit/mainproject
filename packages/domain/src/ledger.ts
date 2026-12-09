import type { Currency, Paise } from "./money.js";

/**
 * Double-entry journal rules (PRD §10 ledger rule, §27).
 * A journal is immutable once posted. Corrections are new journals produced by reversalOf().
 * The database enforces the same invariants independently (see packages/db migrations).
 */
export type Direction = "debit" | "credit";

export interface JournalLine {
  accountCode: string;
  direction: Direction;
  amount: Paise;
  currency: Currency;
}

export class UnbalancedJournalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnbalancedJournalError";
  }
}

export function validateJournal(lines: readonly JournalLine[]): void {
  if (lines.length < 2) throw new UnbalancedJournalError("journal needs at least two lines");
  const totals = new Map<Currency, { debit: Paise; credit: Paise }>();
  for (const line of lines) {
    if (line.amount <= 0n) throw new UnbalancedJournalError(`line amount must be positive (${line.accountCode})`);
    const t = totals.get(line.currency) ?? { debit: 0n, credit: 0n };
    t[line.direction] += line.amount;
    totals.set(line.currency, t);
  }
  for (const [currency, t] of totals) {
    if (t.debit !== t.credit) {
      throw new UnbalancedJournalError(`journal unbalanced in ${currency}: debit ${t.debit} != credit ${t.credit}`);
    }
  }
}

/** Lines that exactly cancel the given journal. */
export function reversalOf(lines: readonly JournalLine[]): JournalLine[] {
  return lines.map((l) => ({ ...l, direction: l.direction === "debit" ? "credit" : "debit" }));
}
