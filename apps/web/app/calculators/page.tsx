import type { Metadata } from "next";
import { FixedRateCalc } from "../../components/FixedRateCalc";
import { RecurringCalc } from "../../components/RecurringCalc";
import { ScenarioDemo } from "../../components/ScenarioDemo";

export const metadata: Metadata = { title: "Calculators | WealthySecret" };

const CALCS = [
  {
    id: "c1",
    title: "1. Regular contributions",
    text: "What a fixed amount paid every day, week or month adds up to at a rate you assume. Change when in each period the money goes in; it makes a difference.",
    tool: <RecurringCalc full />,
  },
  {
    id: "c2",
    title: "2. Market scenarios",
    text: "Market-linked investments have no fixed rate. So we show three paths side by side: falling, flat and rising. Real markets move between them, often within the same year.",
    tool: <ScenarioDemo showLink={false} />,
  },
  {
    id: "c3",
    title: "3. Fixed-rate arithmetic",
    text: "Simple and compound interest, shown as plain arithmetic. The 1% monthly plan this relates to is not available, cannot be joined and is not offered.",
    tool: <FixedRateCalc />,
  },
];

export default function Calculators() {
  return (
    <>
      <section className="page-head" aria-labelledby="calc-title">
        <div className="container head-split">
          <h1 id="calc-title">Calculators</h1>
          <p className="lead">
            Every result is worked out on our server, saved with its own reference, inputs and formula version, and can be reproduced exactly.
            They are illustrations, not offers or forecasts.
          </p>
        </div>
      </section>
      {CALCS.map((c, i) => (
        <section key={c.id} className={`sec calc-sec${i === 1 ? " calc-sec-wide band-2" : ""}`} aria-labelledby={c.id}>
          <div className="container calc-grid">
            <div className="calc-copy">
              <h2 id={c.id}>{c.title}</h2>
              <p>{c.text}</p>
            </div>
            <div className="calc-tool">{c.tool}</div>
          </div>
        </section>
      ))}
    </>
  );
}
