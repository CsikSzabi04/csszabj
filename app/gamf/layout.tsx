import type { Metadata } from "next";
import { Caveat, JetBrains_Mono, Literata } from "next/font/google";
import "./desk/desk.css";

// Book typography of the study desk: a screen-reading serif for the pages, a mono for listings and
// a handwriting face for the sticky notes. latin-ext has the Hungarian ő / ű.
const book = Literata({ subsets: ["latin", "latin-ext"], variable: "--font-book", display: "swap" });
const code = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-code", display: "swap" });
const hand = Caveat({ subsets: ["latin", "latin-ext"], variable: "--font-hand", display: "swap" });

// Private study area: reachable only by direct link (not in the navigation or the sitemap, noindex).
export const metadata: Metadata = {
  title: "GAMF",
  robots: { index: false, follow: false },
};

export default function GamfLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${book.variable} ${code.variable} ${hand.variable}`}>{children}</div>;
}
