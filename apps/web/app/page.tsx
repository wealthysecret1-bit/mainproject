import Image from "next/image";
import Link from "next/link";
import { FilmLoop } from "../components/FilmLoop";
import { OrderRoute, type Stage } from "../components/OrderRoute";
import { RecurringCalc } from "../components/RecurringCalc";
import { ScenarioDemo } from "../components/ScenarioDemo";

type Row = { name: string; detail?: string; value: string };
type Group = { group: string; rows: Row[] };

// Catalogue scope as planned. Nothing is open for investment until each product
// passes legal review and partner approval; values reflect that honestly.
const CATALOGUE: Group[] = [
  {
    group: "Metals",
    rows: [
      { name: "Digital gold", detail: "24 karat, 99.9% purity, held by a regulated vault partner", value: "In review" },
      { name: "Digital silver", detail: "99.9% purity", value: "In review" },
      { name: "Platinum and palladium", value: "Later, if permitted" },
    ],
  },
  {
    group: "Exchange-traded funds",
    rows: [
      { name: "Equity ETFs", detail: "Broad market, mid and small cap, sector", value: "In review" },
      { name: "Debt ETFs", detail: "Government securities, state loans, PSU and target maturity", value: "In review" },
      { name: "Gold and silver ETFs", value: "In review" },
    ],
  },
  {
    group: "Bonds",
    rows: [
      { name: "Government securities and T-Bills", value: "In review" },
      { name: "Sovereign Gold Bonds", value: "In review" },
      { name: "Corporate bonds and NCDs", detail: "Rating, agency and date shown on every bond", value: "In review" },
    ],
  },
  {
    group: "Not offered",
    rows: [
      { name: "Leveraged and inverse ETFs", value: "Not offered" },
      { name: "1% monthly plan", detail: "Cannot be joined or paid for", value: "Not available" },
    ],
  },
];


// One example order, further along in each field. Figures add up:
// ₹4,854.37 + 3% GST ₹145.63 = ₹5,000.00; ₹4,854.37 ÷ ₹6,700.50/g = 0.7244 g.
const STEPS: Stage[] = [
  { clause: "First, your payment is received.", state: "Payment received", lines: [["Paid by UPI", "₹5,000.00"]] },
  {
    clause: "Then the partner accepts the order.",
    state: "Order accepted",
    lines: [
      ["Paid by UPI", "₹5,000.00"],
      ["Partner reference", "GLD-48213"],
    ],
  },
  {
    clause: "Then it is bought at a stated price.",
    state: "Executed",
    lines: [
      ["Metal value", "₹4,854.37"],
      ["GST 3%", "₹145.63"],
      ["Price per gram", "₹6,700.50"],
      ["Quantity", "0.7244 g"],
    ],
  },
  {
    clause: "Finally it settles into your holding.",
    state: "Settled",
    lines: [
      ["Quantity", "0.7244 g"],
      ["Held by", "Vault partner"],
      ["Record as of", "14:32 IST"],
    ],
  },
];

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: "Can I invest today?",
    a: "Not yet. Each product opens only after legal review and partner approval. Until then the calculators are open to everyone.",
  },
  {
    q: "Who holds my investments?",
    a: "The authorised partner or custodian for each product. Your holdings are shown from their records, with the time they were last updated.",
  },
  {
    q: "Can I lose money?",
    a: "Yes. ETFs, bonds and metals rise and fall in value, and you can get back less than you put in. That is why we show scenarios, never promised returns.",
  },
  {
    q: "What is the 1% monthly plan?",
    a: "It is not available. It cannot be joined or paid for. Its calculator shows arithmetic only and is not an offer.",
  },
  {
    q: "When is a payment successful?",
    a: "Only when the payment provider confirms it to us directly. A page in your browser saying “success” is not proof, so we never treat it as one.",
  },
  {
    q: "Where do I raise a complaint?",
    a: "Every complaint gets a reference number and a recorded outcome. How to reach us, and our grievance officer, is on the disclosures page.",
  },
];

export default function Home() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="intro">
            <h1 id="hero-title">Make informed investment choices</h1>
            <p className="lead">Gold, silver, ETFs and bonds in rupees, through authorised partners.</p>
            <div className="actions">
              <Link href="/calculators" className="btn btn-primary">
                Open the calculators
              </Link>
              <a href="#investments" className="btn">
                What you can explore
              </a>
            </div>
          </div>
          <div className="hero-visual" id="calc">
            <RecurringCalc />
          </div>
        </div>
      </section>

      <section className="sec sec-board" id="investments" aria-labelledby="inv-title">
        <div className="container">
          <div className="head-split">
            <h2 id="inv-title">What you can explore</h2>
            <p className="lead">Digital gold and silver, ETFs and bonds in one place. Bought, held and settled by authorised partners.</p>
          </div>
          <div className="board-grid">
            <div className="board-pics">
              <figure className="pic">
                <div className="frame frame-tall" data-slot="metal" data-alt="Gold bars or coins, stamped with weight and purity">
                  <Image src="/img/400-oz-gold-bars-ab-01.jpg" alt="Stacked gold bars stamped with their weight and purity" fill sizes="(max-width: 60rem) 100vw, 560px" style={{ objectPosition: "40% 50%" }} />
                </div>
                <figcaption>Gold, stamped with its weight and purity. Every metal price we show carries its source and time.</figcaption>
              </figure>
              <div className="pic-pair">
                <figure className="pic">
                  <div className="frame frame-sq" data-slot="coin-gold" data-alt="A historic Indian gold coin">
                    <Image src="/img/gold-dinar.jpg" alt="A Gupta-era gold dinar showing a horseman" fill sizes="(max-width: 60rem) 50vw, 280px" style={{ objectPosition: "22% 50%" }} />
                  </div>
                  <figcaption>Gold dinar, Gupta period, 5th century.</figcaption>
                </figure>
                <figure className="pic">
                  <div className="frame frame-sq" data-slot="coin-silver" data-alt="Historic Indian silver rupee coins">
                    <Image src="/img/two-silver-rupee-coins-from-the-bengal.jpg" alt="Two silver rupee coins held between fingers" fill sizes="(max-width: 60rem) 50vw, 280px" />
                  </div>
                  <figcaption>Silver rupees, Calcutta mint, 18th century.</figcaption>
                </figure>
              </div>
            </div>
            <table className="board">
              <caption className="visually-hidden">Products and their status</caption>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="board-status">Status</th>
                </tr>
              </thead>
              {CATALOGUE.map((g) => (
                <tbody key={g.group} className={g.group === "Not offered" ? "board-off" : undefined}>
                  <tr className="board-group">
                    <th scope="rowgroup" colSpan={2}>
                      {g.group}
                    </th>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.name}>
                      <th scope="row">
                        <span className="board-name">{r.name}</span>
                        {r.detail && <span className="board-detail">{r.detail}</span>}
                      </th>
                      <td className="board-status">
                        <span className={r.value.startsWith("Not") ? "state state-off" : "state"}>{r.value}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      </section>

      <section className="sec band-ink" id="how" aria-labelledby="how-title">
        <div className="container">
          <h2 id="how-title">How an order moves</h2>
          <OrderRoute stages={STEPS} />
        </div>
      </section>

      <section className="sec sec-scn" id="scenarios" aria-labelledby="scn-title">
        <div className="container">
          <div className="head-split">
            <h2 id="scn-title">Scenarios, not promises</h2>
            <p className="lead">Markets fall as well as rise. See three paths for the same money side by side before you decide anything.</p>
          </div>
          <ScenarioDemo />
          <p className="note">Move any slider. Each result is saved with its own reference so it can be reproduced exactly.</p>
        </div>
      </section>

      <section className="sec sec-who" aria-labelledby="who-title">
        <div className="container who-grid">
          <figure className="pic who-pic">
            <div className="frame frame-wide" data-slot="partner" data-alt="Hands at work on precious metal, or the partner's vault">
              <Image src="/img/goldsmith.jpg" alt="A goldsmith's hands engraving a ring at a wooden bench" fill sizes="(max-width: 60rem) 100vw, 720px" style={{ objectPosition: "50% 40%" }} />
            </div>
            <figcaption>A goldsmith engraving a ring, Goa.</figcaption>
          </figure>
          <div className="letter">
            <h2 id="who-title">Who does what</h2>
            <p>
              We are not a broker, a bank or an exchange. <mark>We don’t hold your money</mark>, and we don’t run a wallet.
            </p>
            <p>
              Every purchase is carried out by an authorised partner: a registered broker for ETFs and bonds, a regulated provider for digital
              gold and silver. They execute, they hold and they settle, and their records are the only source of what you own.
            </p>
            <p>
              Our part is everything in between: one place to compare, a clear preview of price, fees and tax before you confirm, and receipts
              that say exactly which step your money is at.
            </p>
            <p>If something goes wrong, you can raise it with us and follow it to a recorded outcome.</p>
            <p className="sign">The WealthySecret team</p>
            <p className="note">Partner names are published here once agreements are signed.</p>
          </div>
        </div>
      </section>

      <section className="sec sec-faq" id="questions" aria-labelledby="faq-title">
        <div className="container faq-grid">
          <h2 id="faq-title">Plain answers</h2>
          <div className="faq">
            {QUESTIONS.map((it, i) => (
              <details key={it.q} open={i === 0}>
                <summary>{it.q}</summary>
                <p>{it.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="band-close" aria-labelledby="close-title">
        <div className="container close">
          <div className="close-copy">
            <h2 id="close-title">See the numbers first</h2>
            <p className="lead">Same money, three markets. Try your own amounts before anything else.</p>
            <Link href="/calculators" className="btn btn-primary">
              Open the calculators
            </Link>
          </div>
          <FilmLoop
            wide={{ src: "/film/scenario-board.mp4", poster: "/film/scenario-board.jpg" }}
            tall={{ src: "/film/scenario-board-portrait.mp4", poster: "/film/scenario-board-portrait.jpg" }}
            label="₹50,000 now and ₹5,000 a month for five years, drawn in falling, flat and rising markets. Illustration only."
          />
        </div>
      </section>
    </>
  );
}
