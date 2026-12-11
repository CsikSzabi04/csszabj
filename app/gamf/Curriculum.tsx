"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, X } from "lucide-react";
import data from "../data/gamf-curricula.json";
import { SUBJECT_HELPERS, type SubjectHelper } from "./helpers";

type Version = "2021" | "2026";

interface Subject {
  id: string;
  name: string;
  sem: number;
  credits: number;
  exam: string;
  hours?: { ea: number; gy: number; l: number };
  group: string;
  prereq: string[];
  prereqText: string | null;
  creditReq: number | null;
  track: string | null;
}

interface CurriculumData {
  name: string;
  version: string;
  semesters: number;
  tracks: string[];
  source: string;
  subjects: Subject[];
}

const CURRICULA = data.curricula as Record<Version, CurriculumData>;
const ALL = "__all__";
const STORAGE_KEY = "gamf-curriculum";

const EXAM: Record<string, string> = { k: "kollokvium", gyj: "gyakorlati jegy", ai: "aláírás" };

const shortGroup = (group: string) => group.replace(/\..*$/, "").replace(/ specializáció.*$/, " spec.").replace(" és Differenciált szakmai ismeretek /specializáció", "");
const hours = (h: Subject["hours"]) => (h ? `${h.ea}+${h.gy}+${h.l}` : "–");

/** Every subject reachable by following `next` from `start` (not including start). */
function reach(start: string, next: (id: string) => string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...next(start)];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...next(id));
  }
  return seen;
}

type MaterialsBySubject = Record<string, { slug: string; title: string; label?: string }[]>;

export default function Curriculum({ materials }: { materials: MaterialsBySubject }) {
  const helpersFor = (id: string): SubjectHelper[] => [
    ...(materials[id] ?? []).map((m) => ({ href: `/gamf/${m.slug}`, label: m.label ?? "Anyag" })),
    ...(SUBJECT_HELPERS[id] ?? []),
  ];

  const [version, setVersion] = useState<Version>("2021");
  const [track, setTrack] = useState<string>("Alkalmazott mesterséges intelligencia");
  const [selected, setSelected] = useState<string | null>(null);

  // Remember the last chosen curriculum and specialization (per browser, a convenience only).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { version?: string; track?: string } | null;
        if (saved?.version === "2021" || saved?.version === "2026") {
          setVersion(saved.version);
          if (saved.track && (saved.track === ALL || CURRICULA[saved.version].tracks.includes(saved.track))) setTrack(saved.track);
        }
      } catch {
        // storage unavailable: keep the defaults
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const choose = (nextVersion: Version, nextTrack: string) => {
    const validTrack = nextTrack === ALL || CURRICULA[nextVersion].tracks.includes(nextTrack) ? nextTrack : CURRICULA[nextVersion].tracks[0];
    setVersion(nextVersion);
    setTrack(validTrack);
    setSelected(null);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: nextVersion, track: validTrack }));
    } catch {
      // ignore
    }
  };

  const curriculum = CURRICULA[version];
  const byId = useMemo(() => new Map(curriculum.subjects.map((s) => [s.id, s])), [curriculum]);
  const dependents = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of curriculum.subjects) for (const p of s.prereq) map.set(p, [...(map.get(p) ?? []), s.id]);
    return map;
  }, [curriculum]);

  const visible = curriculum.subjects.filter((s) => !s.track || track === ALL || s.track === track);
  const semesters = Array.from({ length: curriculum.semesters }, (_, i) => i + 1);

  const current = selected ? byId.get(selected) ?? null : null;
  const ancestors = current ? reach(current.id, (id) => byId.get(id)?.prereq ?? []) : new Set<string>();
  const descendants = current ? reach(current.id, (id) => dependents.get(id) ?? []) : new Set<string>();
  const direct = new Set(current?.prereq ?? []);
  const directDeps = new Set(current ? dependents.get(current.id) ?? [] : []);

  const cardState = (id: string) => {
    if (!current) return "idle";
    if (id === current.id) return "selected";
    if (direct.has(id)) return "prereq";
    if (directDeps.has(id)) return "dependent";
    if (ancestors.has(id)) return "prereq-far";
    if (descendants.has(id)) return "dependent-far";
    return "dim";
  };

  const cardClass: Record<string, string> = {
    idle: "border-white/10 bg-[#0d0d14]/90 hover:border-[#9b59b6]/50",
    selected: "border-[#c9a3dd] bg-[#9b59b6]/25 ring-2 ring-[#9b59b6]/60",
    prereq: "border-sky-400/80 bg-sky-500/15",
    "prereq-far": "border-sky-400/35 bg-sky-500/[0.06]",
    dependent: "border-fuchsia-400/80 bg-fuchsia-500/15",
    "dependent-far": "border-fuchsia-400/35 bg-fuchsia-500/[0.06]",
    dim: "border-white/5 bg-[#0d0d14]/60 opacity-35",
  };

  const chip = (id: string, tone: "sky" | "fuchsia") => {
    const s = byId.get(id);
    if (!s) return null;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setSelected(id)}
        className={`rounded-lg border px-2.5 py-1 text-left text-xs transition-colors ${
          tone === "sky" ? "border-sky-400/40 text-sky-200 hover:bg-sky-500/15" : "border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/15"
        }`}
      >
        {s.name} <span className="text-zinc-500">· {s.sem}. félév</span>
      </button>
    );
  };

  return (
    <div className="relative min-h-screen px-4 pb-40 pt-32 text-white">
      <div className="container-custom relative z-10">
        {/* Title + controls */}
        <div className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 font-mono text-xs tracking-[0.25em] text-[#9b59b6]">~/gamf</p>
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Mérnökinformatikus tantárgyháló</h1>
            <p className="mt-2 text-sm text-zinc-400">
              GAMF · BSc · Nappali munkarend ·{" "}
              <a href={curriculum.source} target="_blank" rel="noopener noreferrer" className="underline decoration-zinc-600 underline-offset-2 hover:text-white">
                hivatalos mintatanterv (PDF)
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <p className="mb-1.5 text-[11px] uppercase tracking-wider text-zinc-500">Tanterv</p>
              <div className="flex overflow-hidden rounded-xl border border-white/10">
                {(["2021", "2026"] as Version[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => choose(v, track)}
                    aria-pressed={version === v}
                    className={`px-4 py-2 text-sm font-medium transition-colors ${version === v ? "bg-[#9b59b6] text-white" : "text-zinc-300 hover:bg-white/5"}`}
                  >
                    {v}-től érvényes
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[11px] uppercase tracking-wider text-zinc-500">Specializáció</span>
              <select
                value={track}
                onChange={(e) => choose(version, e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0d0d14] px-3 py-2 text-sm text-zinc-200 outline-none focus:border-[#9b59b6]/70"
              >
                {curriculum.tracks.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value={ALL}>Mind látszik</option>
              </select>
            </label>
          </div>
        </div>

        {/* Legend */}
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
          <span>Kattints egy tárgyra: látod, mire épül és mi épül rá.</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-sky-400 bg-sky-500/30" /> előfeltétel</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-fuchsia-400 bg-fuchsia-500/30" /> ráépülő tárgy</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-sky-400/40 bg-sky-500/10" /> halványabb: a lánc távolabbi tagja</span>
          <span className="inline-flex items-center gap-1.5"><span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">Anyag / ZH / Beadandó</span> segédoldal (a GitHub-linkek a részleteknél)</span>
        </div>

        {/* Semester columns */}
        <div className="-mx-4 overflow-x-auto px-4 pb-4">
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${semesters.length}, minmax(180px, 1fr))`, minWidth: semesters.length * 192 }}>
            {semesters.map((sem) => {
              const items = visible.filter((s) => s.sem === sem);
              return (
                <section key={sem} aria-label={`${sem}. félév`} className="min-w-0">
                  <div className="mb-2 flex items-baseline justify-between border-b border-white/10 pb-1.5">
                    <h2 className="font-bold">{sem}. félév</h2>
                    <span className="font-mono text-[11px] text-zinc-500">{items.length} tárgy</span>
                  </div>
                  <ul className="space-y-2">
                    {items.map((s) => {
                      const helpers = helpersFor(s.id).filter((h) => !h.external);
                      const state = cardState(s.id);
                      return (
                        <li key={s.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelected(selected === s.id ? null : s.id)}
                            onKeyDown={(e) => {
                              // Keys bubbling up from the links inside the card stay theirs.
                              if (e.target !== e.currentTarget) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelected(selected === s.id ? null : s.id);
                              }
                            }}
                            aria-pressed={selected === s.id}
                            className={`cursor-pointer rounded-xl border p-2.5 outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[#9b59b6]/70 ${cardClass[state]}`}
                          >
                            <p className="text-[13px] font-semibold leading-snug text-zinc-100">{s.name}</p>
                            <p className="mt-1 font-mono text-[11px] text-zinc-400">
                              {s.credits} kr · {s.exam} · {hours(s.hours)}
                            </p>
                            <p className="mt-0.5 truncate text-[10.5px] text-zinc-500" title={s.group}>
                              {shortGroup(s.group)}
                            </p>
                            {(s.creditReq || helpers.length > 0 || (track === ALL && s.track)) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {s.creditReq && (
                                  <span className="rounded border border-amber-400/40 px-1.5 py-0.5 text-[10px] text-amber-200">{s.creditReq} kr után</span>
                                )}
                                {track === ALL && s.track && (
                                  <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400">{s.track}</span>
                                )}
                                {helpers.map((h) =>
                                  h.external ? (
                                    <a
                                      key={h.href}
                                      href={h.href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200 transition-colors hover:bg-white/20"
                                    >
                                      {h.label} ↗
                                    </a>
                                  ) : (
                                    <Link
                                      key={h.href}
                                      href={h.href}
                                      onClick={(e) => e.stopPropagation()}
                                      className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/35"
                                    >
                                      {h.label} →
                                    </Link>
                                  ),
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      </div>

      {/* Details of the selected subject */}
      {current && (
        <aside
          aria-label="A kiválasztott tárgy"
          className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-3xl rounded-2xl border border-[#9b59b6]/40 bg-[#0a0a0f]/95 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-snug">{current.name}</h2>
              <p className="mt-0.5 font-mono text-xs text-zinc-400">
                {current.sem}. félév · {current.credits} kredit · {EXAM[current.exam] ?? current.exam}
                {current.hours && ` · ea ${current.hours.ea} / gy ${current.hours.gy} / lab ${current.hours.l}`}
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">{current.group}</p>
            </div>
            <button type="button" onClick={() => setSelected(null)} aria-label="Bezárás" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[11px] uppercase tracking-wider text-sky-300">Erre épül</p>
              <div className="flex flex-wrap gap-1.5">
                {current.prereq.length ? current.prereq.map((id) => chip(id, "sky")) : <span className="text-xs text-zinc-500">Nincs előfeltétele.</span>}
                {current.prereqText && <span className="text-xs text-zinc-400">Megjegyzés: {current.prereqText}</span>}
                {current.creditReq && <span className="text-xs text-amber-200">{current.creditReq} kredit teljesítése után</span>}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] uppercase tracking-wider text-fuchsia-300">Ez épül rá</p>
              <div className="flex flex-wrap gap-1.5">
                {directDeps.size ? [...directDeps].map((id) => chip(id, "fuchsia")) : <span className="text-xs text-zinc-500">Semmi nem épül rá közvetlenül.</span>}
              </div>
            </div>
          </div>

          {helpersFor(current.id).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-white/5 pt-3">
              {helpersFor(current.id).map((h) =>
                h.external ? (
                  <a
                    key={h.href}
                    href={h.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:bg-white/10"
                  >
                    {h.label} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <Link
                    key={h.href}
                    href={h.href}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                  >
                    <BookOpen className="h-4 w-4" aria-hidden="true" /> {h.label === "Anyag" ? "Tananyag magyarázatokkal" : h.label === "Beadandó" ? "Beadandó diasora" : `${h.label}-gyakorló`} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ),
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
