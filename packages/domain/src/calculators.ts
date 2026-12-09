import { Decimal } from "decimal.js";
import type { Paise } from "./money.js";

/**
 * Educational calculators (PRD §21.5, §33, FR-039..FR-043).
 * - Arithmetic in decimal.js at 40 significant digits; rounded once, at the end, half-even, to whole paise.
 * - Every result carries formula id/version, inputs, assumptions, timestamp and mandatory labels so it is reproducible.
 * - Nothing here is an offer. The fixed-rate illustration is always labelled as not available.
 */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

export const ILLUSTRATIVE_LABEL = "Illustration only. Not an offer, forecast or promise of returns.";
export const FIXED_RATE_LABEL =
  "The fixed-return plan is not available. This calculation is for education only and is not an offer.";
export const MARKET_RISK_LABEL =
  "Market-linked investments can fall in value, including loss of capital. Past performance is not a reliable indicator of future returns.";
export const FEES_TAX_LABEL = "Excludes fees, charges and taxes unless stated.";

export interface Illustration<I, O> {
  formulaId: string;
  formulaVersion: number;
  inputs: I;
  outputs: O;
  assumptions: string[];
  labels: string[];
  computedAt: string;
}

function toPaise(value: Decimal): Paise {
  return BigInt(value.toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).toFixed(0));
}

function assertMonths(months: number): void {
  if (!Number.isInteger(months) || months < 1 || months > 600) throw new RangeError("months must be an integer 1..600");
}

function parseRate(rate: string, name: string, min: number, max: number): Decimal {
  const r = new D(rate);
  if (!r.isFinite() || r.lt(min) || r.gt(max)) throw new RangeError(`${name} must be between ${min} and ${max}`);
  return r;
}

function assertPositivePaise(amount: Paise, name: string): void {
  if (amount <= 0n) throw new RangeError(`${name} must be positive`);
}

export interface FixedRateInputs {
  principal: Paise;
  /** Decimal string, e.g. "0.01" for 1% per month. */
  monthlyRate: string;
  months: number;
  method: "simple" | "compound_monthly";
}

export interface FixedRateOutputs {
  principal: Paise;
  totalInterest: Paise;
  maturityValue: Paise;
}

/** Simple: P × r × n. Monthly compounding: P × (1 + r)^n. */
export function fixedRateIllustration(inputs: FixedRateInputs, now: Date = new Date()): Illustration<FixedRateInputs, FixedRateOutputs> {
  assertPositivePaise(inputs.principal, "principal");
  assertMonths(inputs.months);
  const r = parseRate(inputs.monthlyRate, "monthlyRate", 0, 1);
  const p = new D(inputs.principal.toString());
  const maturity = inputs.method === "simple" ? p.plus(p.times(r).times(inputs.months)) : p.times(r.plus(1).pow(inputs.months));
  const maturityValue = toPaise(maturity);
  return {
    formulaId: inputs.method === "simple" ? "fixed_rate.simple" : "fixed_rate.compound_monthly",
    formulaVersion: 1,
    inputs,
    outputs: { principal: inputs.principal, totalInterest: maturityValue - inputs.principal, maturityValue },
    assumptions: [
      inputs.method === "simple" ? "Simple interest: principal × monthly rate × months." : "Interest compounded monthly: principal × (1 + monthly rate)^months.",
      "No withdrawals, defaults or early exit during the tenure.",
    ],
    labels: [FIXED_RATE_LABEL, ILLUSTRATIVE_LABEL, FEES_TAX_LABEL],
    computedAt: now.toISOString(),
  };
}

export const FREQUENCIES = { daily: 365, weekly: 52, monthly: 12 } as const;
export type Frequency = keyof typeof FREQUENCIES;

export interface RecurringInputs {
  contribution: Paise;
  frequency: Frequency;
  periods: number;
  /** Assumed nominal annual rate as decimal string, e.g. "0.08". Not guaranteed. */
  assumedAnnualRate: string;
  timing: "beginning" | "end";
}

export interface RecurringOutputs {
  totalContributions: Paise;
  estimatedValue: Paise;
}

/** Future value of a level annuity: A × ((1+i)^n − 1) / i, × (1+i) if paid at the beginning of each period. */
export function recurringContributionIllustration(inputs: RecurringInputs, now: Date = new Date()): Illustration<RecurringInputs, RecurringOutputs> {
  assertPositivePaise(inputs.contribution, "contribution");
  if (!Number.isInteger(inputs.periods) || inputs.periods < 1 || inputs.periods > 365 * 50) throw new RangeError("periods out of range");
  const annual = parseRate(inputs.assumedAnnualRate, "assumedAnnualRate", -0.99, 1);
  const perYear = FREQUENCIES[inputs.frequency];
  const i = annual.div(perYear);
  const a = new D(inputs.contribution.toString());
  let fv = i.isZero() ? a.times(inputs.periods) : a.times(i.plus(1).pow(inputs.periods).minus(1)).div(i);
  if (inputs.timing === "beginning") fv = fv.times(i.plus(1));
  return {
    formulaId: "recurring_contribution.annuity_fv",
    formulaVersion: 1,
    inputs,
    outputs: { totalContributions: inputs.contribution * BigInt(inputs.periods), estimatedValue: toPaise(fv) },
    assumptions: [
      `Assumed annual rate ${annual.times(100).toString()}% (nominal), applied per ${inputs.frequency} period (${perYear} per year).`,
      `Contributions made at the ${inputs.timing} of each period.`,
      "Period count is nominal; a date-aware schedule may differ slightly.",
    ],
    labels: [ILLUSTRATIVE_LABEL, MARKET_RISK_LABEL, FEES_TAX_LABEL],
    computedAt: now.toISOString(),
  };
}

export interface ScenarioInputs {
  lumpSum: Paise;
  monthlyContribution: Paise;
  months: number;
  annualRates: { negative: string; flat: string; positive: string };
}

export interface ScenarioOutputs {
  totalInvested: Paise;
  negative: Paise;
  flat: Paise;
  positive: Paise;
}

/** Market-linked scenarios (ETF/metals): never a single assured number. Contributions at end of month. */
export function marketScenarioIllustration(inputs: ScenarioInputs, now: Date = new Date()): Illustration<ScenarioInputs, ScenarioOutputs> {
  assertMonths(inputs.months);
  if (inputs.lumpSum < 0n || inputs.monthlyContribution < 0n || inputs.lumpSum + inputs.monthlyContribution === 0n) {
    throw new RangeError("lumpSum and monthlyContribution must be non-negative and not both zero");
  }
  const negative = parseRate(inputs.annualRates.negative, "negative rate", -0.99, 0);
  if (!negative.isNegative()) throw new RangeError("negative scenario rate must be below zero");
  const rates = {
    negative,
    flat: parseRate(inputs.annualRates.flat, "flat rate", -0.99, 1),
    positive: parseRate(inputs.annualRates.positive, "positive rate", 0, 1),
  };
  const value = (annual: Decimal): Paise => {
    const i = annual.div(12);
    const growth = i.plus(1).pow(inputs.months);
    const lump = new D(inputs.lumpSum.toString()).times(growth);
    const c = new D(inputs.monthlyContribution.toString());
    const stream = i.isZero() ? c.times(inputs.months) : c.times(growth.minus(1)).div(i);
    return toPaise(lump.plus(stream));
  };
  return {
    formulaId: "market.scenarios_monthly",
    formulaVersion: 1,
    inputs,
    outputs: {
      totalInvested: inputs.lumpSum + inputs.monthlyContribution * BigInt(inputs.months),
      negative: value(rates.negative),
      flat: value(rates.flat),
      positive: value(rates.positive),
    },
    assumptions: [
      "Hypothetical constant annual rates, compounded monthly; real returns vary and can be negative in any period.",
      "Monthly contributions made at the end of each month.",
    ],
    labels: [ILLUSTRATIVE_LABEL, MARKET_RISK_LABEL, FEES_TAX_LABEL],
    computedAt: now.toISOString(),
  };
}
