"use client";

import { useId, useState } from "react";
import { formatPaise, percentToRate } from "../lib/api";
import { useCalculator } from "../lib/useCalculator";
import { Assumptions, InstHead, PlateFoot, Range } from "./CalcParts";
import { Choice } from "./Choice";
import { Flap } from "./Flap";

type Out = { totalContributions: string; estimatedValue: string };
const PER_YEAR = { daily: 365, weekly: 52, monthly: 12 } as const;
type Freq = keyof typeof PER_YEAR;
const EACH: Record<Freq, string> = { monthly: "Each month", weekly: "Each week", daily: "Each day" };

export function RecurringCalc({ full = false }: { full?: boolean }) {
  const id = useId();
  const [amount, setAmount] = useState("5000");
  const [years, setYears] = useState(10);
  const [ratePct, setRatePct] = useState("8");
  const [frequency, setFrequency] = useState<Freq>("monthly");
  const [timing, setTiming] = useState<"beginning" | "end">("end");

  const state = useCalculator<Out>("recurring", {
    contribution: amount.trim() || "0",
    frequency,
    periods: years * PER_YEAR[frequency],
    assumedAnnualRate: percentToRate(ratePct),
    timing,
  });
  const r = state.result;

  return (
    <div className="inst" data-ui aria-busy={state.status === "loading"}>
      <InstHead name="Recurring contribution" tag="Illustration" />

      <div className="inst-fields">
        <label className="fld" htmlFor={`${id}-amt`}>
          <span className="fld-name">{EACH[frequency]}</span>
          <span className="money">
            <span aria-hidden="true">₹</span>
            <input
              id={`${id}-amt`}
              name="contribution"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
          </span>
        </label>
        <Range
          id={`${id}-yrs`}
          label="For"
          display={`${years} ${years === 1 ? "year" : "years"}`}
          min={1}
          max={30}
          value={years}
          onChange={(e) => setYears(Number(e.target.value))}
        />
        <Range
          id={`${id}-rate`}
          label="Assumed yearly rate"
          display={`${ratePct}%`}
          min={-10}
          max={15}
          step={0.5}
          value={ratePct}
          onChange={(e) => setRatePct(e.target.value)}
        />
        {full && (
          <>
            <Choice
              legend="How often"
              value={frequency}
              onChange={setFrequency}
              options={[
                { value: "monthly", label: "Monthly" },
                { value: "weekly", label: "Weekly" },
                { value: "daily", label: "Daily" },
              ]}
            />
            <Choice
              legend="Paid at the"
              value={timing}
              onChange={setTiming}
              options={[
                { value: "end", label: "End of period" },
                { value: "beginning", label: "Start of period" },
              ]}
            />
          </>
        )}
      </div>

      <div className={state.status === "ready" ? "plate" : "plate is-stale"}>
        <div className="plate-figs" aria-live="polite">
          <div className="plate-main">
            <span className="plate-k">Illustrative value</span>
            <Flap className="fig-xl" text={r ? formatPaise(r.outputs.estimatedValue) : "₹0"} />
          </div>
          <div>
            <span className="plate-k">You put in</span>
            <Flap className="fig-m" text={r ? formatPaise(r.outputs.totalContributions) : "₹0"} />
          </div>
        </div>
        <PlateFoot r={r} fallback="Illustration only. Not an offer." error={state.status === "error" ? state.message : undefined} />
      </div>
      {full && <Assumptions r={r} />}
    </div>
  );
}
