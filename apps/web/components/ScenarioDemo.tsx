"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { formatPaise, percentToRate } from "../lib/api";
import { useCalculator } from "../lib/useCalculator";
import { InstHead, PlateFoot, Range } from "./CalcParts";
import { Flap } from "./Flap";

type Out = { totalInvested: string; negative: string; flat: string; positive: string };

const ROWS = [
  { key: "negative", name: "Falling market" },
  { key: "flat", name: "Flat market" },
  { key: "positive", name: "Rising market" },
] as const;

export function ScenarioDemo({ showLink = true }: { showLink?: boolean }) {
  const id = useId();
  const [lump, setLump] = useState(50000);
  const [monthly, setMonthly] = useState(5000);
  const [years, setYears] = useState(5);
  const [neg, setNeg] = useState("-6");
  const [flat, setFlat] = useState("0");
  const [pos, setPos] = useState("8");

  const state = useCalculator<Out>("market-scenarios", {
    lumpSum: String(lump),
    monthlyContribution: String(monthly),
    months: years * 12,
    annualRates: { negative: percentToRate(neg), flat: percentToRate(flat), positive: percentToRate(pos) },
  });
  const r = state.result;
  // Display scaling only: bar lengths relative to the largest figure the server returned.
  const invested = r ? Number(BigInt(r.outputs.totalInvested)) : 0;
  const values = r ? ROWS.map((row) => Number(BigInt(r.outputs[row.key]))) : [0, 0, 0];
  const max = Math.max(1, invested, ...values);

  return (
    <div className="scn" data-ui aria-busy={state.status === "loading"}>
      <div className="scn-controls">
        <InstHead name="Three paths for the same money" tag="Illustration" />
        <div className="inst-fields">
          <Range id={`${id}-lump`} label="Lump sum" display={formatPaise(String(lump * 100))} min={0} max={500000} step={5000} value={lump} onChange={(e) => setLump(Number(e.target.value))} />
          <Range id={`${id}-mon`} label="Each month" display={formatPaise(String(monthly * 100))} min={0} max={50000} step={500} value={monthly} onChange={(e) => setMonthly(Number(e.target.value))} />
          <Range id={`${id}-yrs`} label="Years" display={String(years)} min={1} max={30} value={years} onChange={(e) => setYears(Number(e.target.value))} />
          <Range id={`${id}-neg`} label="Falling market, a year" display={`${neg}%`} min={-20} max={-1} step={0.5} value={neg} onChange={(e) => setNeg(e.target.value)} />
          <Range id={`${id}-flat`} label="Flat market, a year" display={`${flat}%`} min={-2} max={2} step={0.5} value={flat} onChange={(e) => setFlat(e.target.value)} />
          <Range id={`${id}-pos`} label="Rising market, a year" display={`${pos}%`} min={1} max={15} step={0.5} value={pos} onChange={(e) => setPos(e.target.value)} />
        </div>
        {showLink && (
          <Link className="text-link" href="/calculators">
            All calculators
          </Link>
        )}
      </div>

      <div className={state.status === "ready" ? "plate scn-plate" : "plate scn-plate is-stale"}>
        <ul className="scn-rows" role="list" aria-live="polite">
          {ROWS.map((row, i) => (
            <li className={`scn-row scn-${row.key}`} key={row.key}>
              <span className="plate-k">{row.name}</span>
              <Flap className="fig-l" text={r ? formatPaise(r.outputs[row.key]) : "₹0"} />
              <span className="track" aria-hidden="true">
                <span className="track-fill" style={{ transform: `scaleX(${(values[i] ?? 0) / max})` }} />
                <span className="track-mark" style={{ transform: `translateX(${(invested / max) * 100}%)` }} />
              </span>
            </li>
          ))}
        </ul>
        <p className="scn-invested">
          <span className="key-mark" aria-hidden="true" />
          You put in <Flap className="fig-s" text={r ? formatPaise(r.outputs.totalInvested) : "₹0"} />
        </p>
        <PlateFoot r={r} fallback="Illustration only. Not an offer." error={state.status === "error" ? state.message : undefined} />
      </div>
    </div>
  );
}
