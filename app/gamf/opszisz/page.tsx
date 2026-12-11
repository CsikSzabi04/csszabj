import type { Metadata } from "next";
import OsDesk from "./OsDesk";

export const metadata: Metadata = {
  title: "Operációs rendszerek – ZH-gyakorló",
  robots: { index: false, follow: false },
};

export default function OpsziszPage() {
  return <OsDesk />;
}
