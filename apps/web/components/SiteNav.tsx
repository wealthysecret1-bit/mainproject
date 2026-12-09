import Link from "next/link";
import { NavMenu } from "./NavMenu";

const LINKS = [
  { href: "/#investments", label: "Investments" },
  { href: "/#how", label: "How it works" },
  { href: "/calculators", label: "Calculators" },
  { href: "/disclosures", label: "Disclosures" },
];

export function SiteNav() {
  return (
    <header className="nav-wrap">
      <div className="container">
        <div className="nav">
          <Link href="/" className="wordmark">
            WealthySecret
          </Link>
          <nav aria-label="Main" className="nav-links">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
          </nav>
          <Link href="/calculators" className="btn btn-nav">
            Try a calculator
          </Link>
          <NavMenu links={LINKS} />
        </div>
      </div>
    </header>
  );
}
