import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Material } from "./types";
import Assignments, { PlainText } from "./Assignments";

/** A subject page that has only assignments (no chapters for the book): the decks on their own. */
export default function AssignmentPage({ material }: { material: Material }) {
  return (
    <div className="relative min-h-screen px-4 pb-24 pt-28 text-white md:pt-32">
      <div className="mx-auto max-w-[1000px]">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link href="/gamf" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Tantárgyháló
          </Link>
          <p className="font-mono text-xs tracking-[0.2em] text-[#9b59b6]">~/gamf/{material.slug}</p>
        </div>
        <h1 className="mb-3 text-3xl font-bold tracking-tight md:text-5xl">{material.title}</h1>
        {material.intro && <PlainText text={material.intro} className="mb-8 text-base text-zinc-400" />}
        <Assignments assignments={material.assignments ?? []} />
      </div>
    </div>
  );
}
