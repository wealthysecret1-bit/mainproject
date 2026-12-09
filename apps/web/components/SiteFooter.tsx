import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-colophon">
          <p className="wordmark">WealthySecret</p>
          <p>
            Make informed investment choices with WealthySecret. WealthySecret is not a broker, bank, NBFC, custodian, asset manager or
            exchange. Investments are made through authorised partners. Market-linked investments can fall in value; read all product
            documents before investing. Times on this site are shown in India Standard Time.
          </p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/#investments">Investments</Link>
          <Link href="/#how">How an order moves</Link>
          <Link href="/calculators">Calculators</Link>
          <Link href="/#questions">Questions</Link>
          <Link href="/disclosures">Disclosures</Link>
          <Link href="/disclosures#grievances">How to raise a complaint</Link>
        </nav>
        <p className="credits" data-credits>
          Photographs:{" "}
          <a href="https://commons.wikimedia.org/w/index.php?curid=34848477">400-oz Gold Bars</a> by Andrzej Barabasz (Chepry),{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>;{" "}
          <a href="https://commons.wikimedia.org/w/index.php?curid=189244250">Kumaragupta I Rhinoceros Slayer Type Gold Dinar</a> by Shivlee,{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>;{" "}
          <a href="https://commons.wikimedia.org/w/index.php?curid=136192492">Two silver rupee coins from the Bengal Presidency</a> by
          Billjones94, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>;{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Traditional_goldsmith_engraving_a_ring,_Goa,_India.jpg">Traditional goldsmith engraving a ring, Goa</a>{" "}
          by SerChevalerie, CC0; all via Wikimedia Commons.
        </p>
      </div>
    </footer>
  );
}
