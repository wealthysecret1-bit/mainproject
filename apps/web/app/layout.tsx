import type { Metadata, Viewport } from "next";
import { Chivo_Mono } from "next/font/google";
import { SiteFooter } from "../components/SiteFooter";
import { SiteNav } from "../components/SiteNav";
import "./globals.css";

const chivo = Chivo_Mono({ subsets: ["latin"], weight: ["400", "500", "800"], display: "swap", variable: "--font-chivo" });

export const metadata: Metadata = {
  title: "Make informed investment choices | WealthySecret",
  description:
    "Digital gold and silver, ETFs and bonds in one place, in rupees, through authorised partners. Scenarios, not promises.",
};

// Browser bar matches the paper on phones.
export const viewport: Viewport = { themeColor: "#eceff3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={chivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        <a href="#main" className="skip">
          Skip to content
        </a>
        <SiteNav />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
