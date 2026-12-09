import type { Metadata } from "next";

export const metadata: Metadata = { title: "Disclosures | WealthySecret" };

const SECTIONS: { id: string; title: string; body: string[] }[] = [
  {
    id: "role",
    title: "What WealthySecret is",
    body: [
      "WealthySecret is a technology platform. It is not a stockbroker, bank, NBFC, custodian, asset management company or exchange.",
      "Orders, custody, KYC and payments are handled by authorised partners. Each partner’s name, registration and role will be listed here before its products open.",
    ],
  },
  {
    id: "risk",
    title: "Risk",
    body: [
      "ETFs, bonds and precious metals can fall in value. You may get back less than you invest. Past performance is not a reliable indicator of future results.",
      "A bond’s coupon is not its return. Yield to maturity is indicative and depends on the price you pay and on the issuer paying in full and on time.",
      "Metal prices shown as a benchmark are not prices you can buy or sell at. A buy or sell quote always shows its source, time and spread.",
    ],
  },
  {
    id: "illustrations",
    title: "Calculators and illustrations",
    body: [
      "Calculator results are illustrations based on the rates you choose. They are not offers, advice or forecasts.",
      "Every result is stored with a reference number, its inputs, assumptions and formula version, so it can be checked later.",
      "The 1% monthly plan is not available. It cannot be joined or paid for, and no return is promised.",
    ],
  },
  {
    id: "payments",
    title: "Payments and receipts",
    body: [
      "A payment counts as received only when the payment provider confirms it to us directly. Receipts say separately whether a payment is received, pending verification, accepted by the partner, executed or settled.",
      "We will never ask for your UPI PIN, card PIN, net-banking password or one-time passwords.",
    ],
  },
  {
    id: "privacy",
    title: "Your data",
    body: [
      "We collect only what partners need to verify you and carry out your instructions. We never store full Aadhaar numbers or biometrics. PAN and bank details are always shown masked.",
      "The full privacy policy will be published here before accounts open.",
    ],
  },
  {
    id: "grievances",
    title: "Grievances",
    body: [
      "Every complaint receives a reference number and a recorded outcome, including complaints about mis-selling, unauthorised transactions or privacy.",
      "The grievance officer’s name, email and phone number will be published here before accounts open.",
    ],
  },
];

export default function Disclosures() {
  return (
    <>
      <section className="page-head" aria-labelledby="disc-title">
        <div className="container head-split">
          <h1 id="disc-title">Disclosures</h1>
          <p className="lead">What we are, what we are not, and the risks that come with investing. Last updated 9 December 2026.</p>
        </div>
      </section>
      <div className="sec sec-doc">
        <div className="container doc">
          <nav className="doc-toc" aria-label="On this page">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`}>
                {s.title}
              </a>
            ))}
          </nav>
          <div className="doc-body">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`}>{s.title}</h2>
                {s.body.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </section>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
