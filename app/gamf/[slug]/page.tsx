import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listMaterialSlugs, loadMaterial } from "../materials";
import { buildMaterial } from "../desk/build";
import Desk from "../desk/Desk";
import Assignments from "../Assignments";
import AssignmentPage from "../AssignmentPage";

// One page per material file in app/data/gamf/<slug>.json, prerendered at build time; any other
// slug renders notFound() (loadMaterial returns null), so new files also show up in `next dev`.
export function generateStaticParams() {
  return listMaterialSlugs().map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const material = loadMaterial((await params).slug);
  return { title: material?.title ?? "GAMF", robots: { index: false, follow: false } };
}

export default async function MaterialPage({ params }: Props) {
  const material = loadMaterial((await params).slug);
  if (!material) notFound();
  // Assignments only (no chapters): no empty book or laptop, just the slide decks.
  if (material.sections.length === 0) return <AssignmentPage material={material} />;
  // Built on the server: the highlighter and the parsing stay out of the browser bundle.
  const { book, tests } = buildMaterial(material);
  return (
    <Desk book={book} tests={tests}>
      <Assignments assignments={material.assignments ?? []} heading="Beadandók" />
    </Desk>
  );
}
