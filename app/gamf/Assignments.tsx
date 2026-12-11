import { ArrowUpRight } from "lucide-react";
import type { Assignment } from "./types";
import SlideDeck from "./SlideDeck";

/*
 * Submitted assignments of a subject, each shown as its own slide deck (the slides are images in
 * public/gamf/<folder>/, so they stay viewable even where the original deck is not shared publicly).
 */

type TextPart = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Blank line = new paragraph, "- " lines = a bulleted list (also right after a lead-in line). */
function parts(text: string): TextPart[] {
  const out: TextPart[] = [];
  for (const block of text.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/)) {
    for (const line of block.split("\n")) {
      const bullet = line.match(/^\s*-\s+(.*)$/);
      const prev = out[out.length - 1];
      if (bullet) {
        if (prev?.kind === "ul") prev.items.push(bullet[1]);
        else out.push({ kind: "ul", items: [bullet[1]] });
      } else if (prev?.kind === "p" && !prev.text.endsWith("\n\n")) prev.text += ` ${line.trim()}`;
      else out.push({ kind: "p", text: line.trim() });
    }
    // A blank line always starts a new paragraph.
    const last = out[out.length - 1];
    if (last?.kind === "p") last.text += "\n\n";
  }
  return out.map((p) => (p.kind === "p" ? { ...p, text: p.text.trim() } : p)).filter((p) => p.kind === "ul" || p.text);
}

export function PlainText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`space-y-2 text-[15px] leading-relaxed text-zinc-300 ${className}`}>
      {parts(text).map((part, i) =>
        part.kind === "p" ? (
          <p key={i}>{part.text}</p>
        ) : (
          <ul key={i} className="space-y-1">
            {part.items.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="text-[var(--accent,#9b59b6)]" aria-hidden="true">
                  •
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export default function Assignments({ assignments, heading }: { assignments: Assignment[]; heading?: string }) {
  if (!assignments.length) return null;
  return (
    <section aria-label={heading ?? "Beadandók"} className="space-y-8">
      {heading && (
        <h2 className="text-center text-[11px] uppercase tracking-[0.32em] text-zinc-500">{heading}</h2>
      )}
      {assignments.map((a) => (
        <article key={a.title} className="rounded-2xl border border-white/10 bg-[#0d0d14]/90 p-4 shadow-2xl shadow-black/40 sm:p-6">
          <p className="mb-1 font-mono text-[11px] text-[var(--accent,#9b59b6)]">
            {a.kicker ?? "Beadandó"} · {a.slides.length} dia
          </p>
          <h3 className="mb-3 text-xl font-bold leading-snug text-white sm:text-2xl">{a.title}</h3>
          {a.tags.length > 0 && (
            <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Jellemzők">
              {a.tags.map((t) => (
                <li key={t} className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-zinc-300">
                  {t}
                </li>
              ))}
            </ul>
          )}
          {a.body && <PlainText text={a.body} className="mb-4" />}
          {a.links.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {a.links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-zinc-200 hover:bg-white/10"
                >
                  {l.label} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
          <SlideDeck title={a.title} slides={a.slides} width={a.width} height={a.height} />
        </article>
      ))}
    </section>
  );
}
