"use client";

import Link from "next/link";
import { useRef } from "react";

/** Phone menu. A native <details>, so it opens without script; script only closes it after a tap. */
export function NavMenu({ links }: { links: { href: string; label: string }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  return (
    <details className="nav-menu" ref={ref} onKeyDown={(e) => e.key === "Escape" && close()}>
      <summary>Menu</summary>
      <nav aria-label="Main" className="nav-menu-panel">
        {links.map((l) => (
          <Link key={l.href} href={l.href} onClick={close}>
            {l.label}
          </Link>
        ))}
        <Link href="/calculators" className="btn btn-primary" onClick={close}>
          Try a calculator
        </Link>
      </nav>
    </details>
  );
}
