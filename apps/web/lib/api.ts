// Thin client for the WealthySecret API. All calculation happens server-side;
// this file only sends inputs and formats what comes back for display.

export interface Illustration<O = Record<string, string>> {
  id: string;
  formulaId: string;
  formulaVersion: number;
  inputs: Record<string, unknown>;
  outputs: O;
  assumptions: string[];
  labels: string[];
  computedAt: string;
}

export type CalculatorType = "recurring" | "market-scenarios" | "fixed-rate";

export class ApiError extends Error {}

export async function runCalculator<O>(type: CalculatorType, body: unknown, signal?: AbortSignal): Promise<Illustration<O>> {
  let res: Response;
  try {
    res = await fetch(`/api/calculators/${type}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("The calculator service is not reachable right now.");
  }
  const json = (await res.json().catch(() => null)) as { error?: string; issues?: { message: string }[] } | null;
  if (!res.ok) {
    const detail = json?.issues?.[0]?.message ?? json?.error ?? `Request failed (${res.status})`;
    throw new ApiError(detail);
  }
  return json as unknown as Illustration<O>;
}

/** Percent as typed by a person ("8", "7.5", "-10") → decimal string the API expects ("0.08"). */
export function percentToRate(pct: string): string {
  const n = Number(pct);
  if (!Number.isFinite(n)) return "x";
  return (n / 100).toFixed(8).replace(/\.?0+$/, "") || "0";
}

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Paise string from the API → "₹12,450". Display only. */
export function formatPaise(paise: string, decimals: 0 | 2 = 0): string {
  const p = BigInt(paise);
  const rupees = Number(p) / 100;
  return (decimals === 2 ? inr2 : inr0).format(rupees);
}

const istFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatIST(iso: string): string {
  return `${istFmt.format(new Date(iso))} IST`;
}
