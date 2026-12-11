import type { Metadata } from "next";
import Curriculum from "./Curriculum";
import { materialsBySubject } from "./materials";

export const metadata: Metadata = {
  title: "Mérnökinformatikus tantárgyháló",
  robots: { index: false, follow: false },
};

export default function GamfPage() {
  // Subjects that have a study material page get an "Anyag" button (read from app/data/gamf at build time).
  return <Curriculum materials={materialsBySubject()} />;
}
