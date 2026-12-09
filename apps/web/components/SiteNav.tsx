import Link from "next/link";

export function SiteNav() {
  return (
    <header className="nav-wrap">
      <div className="container">
        <div className="nav">
          <Link href="/" className="wordmark">
            WealthySecret
          </Link>
          <nav aria-label="Main" className="nav-links">
            <Link href="/#investments">Investments</Link>
            <Link href="/#how">How it works</Link>
            <Link href="/calculators">Calculators</Link>
            <Link href="/disclosures">Disclosures</Link>
          </nav>
          <Link href="/calculators" className="btn btn-nav">
            Try a calculator
          </Link>
        </div>
      </div>
    </header>
  );
}
