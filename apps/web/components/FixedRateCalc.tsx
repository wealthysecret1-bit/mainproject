"use client";

import { useId, useState } from "react";
import { formatPaise, percentToRate } from "../lib/api";
import { useCalculator } from "../lib/useCalculator";
import { Assumptions, InstHead, PlateFoot, Range } from "./CalcParts";
import { Choice } from "./Choice";
import { Flap } from "./Flap";

type Out = { principal: string; totalInterest: string; maturityValue: string };
type Method = "simple" | "compound_monthly";

export function FixedRateCalc() {
  const id = useId();
  const [principal, setPrincipal] = useState("100000");
  const [ratePct, setRatePct] = useState("1");
  const [months, setMonths] = useState(12);
  const [method, setMethod] = useState<Method>("simple");

  const state = useCalculator<Out>("fixed-rate", {
    principal: principal.trim() || "0",
    monthlyRate: percentToRate(ratePct),
    months,
    method,
  });
  const r = state.result;

  return (
    <div className="inst" data-ui aria-busy={state.status === "loading"}>
      <InstHead name="Fixed-rate arithmetic" tag="Not available" off />
      <p className="inst-notice">
        The 1% monthly plan cannot be joined or paid for. This shows arithmetic only. It is not an offer and no return is promised.
      </p>

      <div className="inst-fields">
        <label className="fld" htmlFor={`${id}-p`}>
          <span className="fld-name">Amount</span>
          <span className="money">
            <span aria-hidden="true">₹</span>
            <input
              id={`${id}-p`}
              name="principal"
              inputMode="decimal"
              autoComplete="off"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value.replace(/[^0-9.]/g, ""))}
            />
          </span>
        </label>
        <Range id={`${id}-r`} label="Rate a month" display={`${ratePct}%`} min={0} max={3} step={0.1} value={ratePct} onChange={(e) => setRatePct(e.target.value)} />
        <Range id={`${id}-m`} label="For" display={`${months} months`} min={1} max={60} value={months} onChange={(e) => setMonths(Number(e.target.value))} />
        <Choice
          legend="Method"
          value={method}
          onChange={setMethod}
          options={[
            { value: "simple", label: "Simple: P × r × n" },
            { value: "compound_monthly", label: "Compound: P × (1 + r)ⁿ" },
          ]}
        />
      </div>

      <div className={state.status === "ready" ? "plate" : "plate is-stale"}>
        <div className="plate-figs" aria-live="polite">
          <div className="plate-main">
            <span className="plate-k">Arithmetic total</span>
            <Flap className="fig-xl" text={r ? formatPaise(r.outputs.maturityValue) : "₹0"} />
          </div>
          <div>
            <span className="plate-k">Arithmetic interest</span>
            <Flap className="fig-m" text={r ? formatPaise(r.outputs.totalInterest) : "₹0"} />
          </div>
        </div>
        <PlateFoot r={r} fallback="Not available. Illustration only." error={state.status === "error" ? state.message : undefined} />
      </div>
      <Assumptions r={r} />
    </div>
  );
}
