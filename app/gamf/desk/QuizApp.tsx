"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import Link from "next/link";
import { BatteryMedium, BookOpen, Check, Map as MapIcon, Play, RotateCcw, Shuffle, Terminal, Wifi, X } from "lucide-react";
import { questionKey, type Question, type Test } from "../types";
import { Ink } from "./BlockView";
import { answerRuns, scoreEssay } from "./essay";
import { useClock, useStored, writeStored } from "./store";

/* The quiz app running on the laptop screen: test list on the left, one question at a time. */

export interface QuizApi {
  start(id: string): void;
  key(k: string): boolean;
  inView(): boolean;
}

interface Run {
  test: Test;
  questions: Question[];
  index: number;
  picked: Record<string, string[]>;
  checked: Record<string, boolean>;
  selfGrade: Record<string, boolean>;
  /** What the reader typed for the essay questions. */
  answers: Record<string, string>;
  finished: boolean;
  /** A retry of the missed questions: no best score is recorded for it. */
  retry?: boolean;
}

interface Props {
  tests: Test[];
  slug: string;
  subject: string;
  onLive: (keys: string[]) => void;
  onBook: () => void;
  ref?: Ref<QuizApi>;
}

function shuffled<T>(list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const KEYS = "ABCDEFGH";
// "Egyik sem", "Mindegyik", "Mindkettő…" speak about the other answers: they keep their place.
const COLLECTIVE = /^(egyik sem|mindegyik|mindkettő|mind a (két|három|négy|öt))(?![\p{L}])/iu;
// A letter that names an answer in an explanation: "A b)", "az (a)", "a)+d)" (code in backticks excluded).
const LETTER_REF = /(^|[\s(„+])([a-h])\)/g;
// The article before such a letter: "az" before a, e, f (read as a, e, ef), "a" before the rest.
const ARTICLE = /(?<!\p{L})([Aa])z?(\s+\(?)([a-h])\)/gu;

/**
 * The answers of one question in a new random order, relabelled A, B, C… by position. If the
 * explanation names answers by letter (the OS question bank does), those letters follow the shuffle.
 */
function mixOptions(q: Question): Question {
  if (q.type === "text" || q.options.length < 2) return q;
  const pinned = q.options.map((o) => COLLECTIVE.test(o.text.trim()));
  const free = shuffled(q.options.map((_, i) => i).filter((i) => !pinned[i]));
  let next = 0;
  const order = q.options.map((_, i) => (pinned[i] ? i : free[next++])); // order[new] = old
  const newIndex = new Map(order.map((old, i) => [old, i]));
  const options = order.map((old, i) => ({ ...q.options[old], key: KEYS[i] }));
  const explanation = !q.letterRefs
    ? q.explanation
    : q.explanation
        .split(/(`[^`]*`)/)
        .map((part) =>
          part.startsWith("`")
            ? part
            : part
                .replace(LETTER_REF, (all, before: string, letter: string) => {
                  const at = newIndex.get(KEYS.indexOf(letter.toUpperCase()));
                  return at === undefined ? all : `${before}${KEYS[at].toLowerCase()})`;
                })
                .replace(ARTICLE, (_, a: string, gap: string, letter: string) => `${"aef".includes(letter) ? `${a}z` : a}${gap}${letter})`),
        )
        .join("");
  return { ...q, options, explanation };
}

const isRight = (q: Question, picked: string[]) => {
  const right = q.options.filter((o) => o.correct).map((o) => o.key);
  return picked.length === right.length && right.every((k) => picked.includes(k));
};
/** A text question scored by its concepts (typed answer, percentage) instead of self-grading. */
const isEssay = (q: Question) => q.type === "text" && !!q.concepts?.length;
const essayResult = (run: Run, q: Question) => scoreEssay(q.concepts ?? [], run.answers[q.id] ?? "");
/** An essay answer counts as right from this percentage on. */
const ESSAY_PASS = 50;

const passed = (run: Run, q: Question) =>
  !!run.checked[q.id] &&
  (isEssay(q) ? essayResult(run, q).percent >= ESSAY_PASS : q.type === "text" ? !!run.selfGrade[q.id] : isRight(q, run.picked[q.id] ?? []));

/** The run's score in percent: an essay adds its own percentage, every other question all or nothing. */
const runPercent = (run: Run) =>
  Math.round(
    (run.questions.reduce((n, x) => n + (isEssay(x) ? (run.checked[x.id] ? essayResult(run, x).percent / 100 : 0) : passed(run, x) ? 1 : 0), 0) /
      run.questions.length) *
      100,
  );

export default function QuizApp({ tests, slug, subject, onLive, onBook, ref }: Props) {
  const [run, setRun] = useState<Run | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(false);
  const storageKey = `gamf-quiz:${slug}`;
  const clock = useClock();
  const bestsRaw = useStored(storageKey, "{}");
  const bests = useMemo<Record<string, number>>(() => {
    try {
      return JSON.parse(bestsRaw);
    } catch {
      return {};
    }
  }, [bestsRaw]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (visibleRef.current = e.intersectionRatio > 0.35), { threshold: [0, 0.35, 0.7] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const featured = tests.find((t) => t.featured) ?? tests[0];
  // Distinct questions: the OS bank repeats some questions across tests under different ids.
  const total = useMemo(() => new Set(tests.flatMap((t) => t.questions.map(questionKey))).size, [tests]);
  const hasEssays = useMemo(() => tests.some((t) => t.questions.some(isEssay)), [tests]);

  // Every start: the questions in a random order, and the answers of each question shuffled too.
  const start = (test: Test, questions?: Question[]) => {
    const order = shuffled(questions ?? test.questions);
    setRun({
      test,
      questions: (test.random && !questions ? order.slice(0, test.random) : order).map(mixOptions),
      index: 0,
      picked: {},
      checked: {},
      selfGrade: {},
      answers: {},
      finished: false,
      retry: !!questions,
    });
    mainRef.current?.scrollTo({ top: 0 });
  };

  const q = run && !run.finished ? run.questions[run.index] : null;
  const picked = (q && run?.picked[q.id]) || [];
  const checked = !!(q && run?.checked[q.id]);

  const update = (patch: Partial<Run>) => setRun((r) => (r ? { ...r, ...patch } : r));
  const toggle = (key: string) => {
    if (!run || !q || checked || q.type === "text") return;
    const next = q.type === "multi" ? (picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]) : [key];
    update({ picked: { ...run.picked, [q.id]: next } });
  };
  const essay = !!q && isEssay(q);
  const typed = (q && run?.answers[q.id]) || "";
  const canCheck = !!q && (essay ? typed.trim() !== "" : q.type === "text" || picked.length > 0);
  const check = () => run && q && canCheck && update({ checked: { ...run.checked, [q.id]: true } });
  const write = (id: string, text: string) => setRun((r) => (r ? { ...r, answers: { ...r.answers, [id]: text } } : r));
  const grade = (knew: boolean) => run && q && update({ selfGrade: { ...run.selfGrade, [q.id]: knew } });
  const go = (i: number) => {
    update({ index: i });
    mainRef.current?.scrollTo({ top: 0 });
  };
  const finish = () => {
    if (!run) return;
    const percent = runPercent(run);
    if (!run.retry) {
      writeStored(storageKey, JSON.stringify({ ...bests, [run.test.id]: Math.max(bests[run.test.id] ?? 0, percent) }));
    }
    update({ finished: true });
    mainRef.current?.scrollTo({ top: 0 });
  };
  const next = () => (run && run.index + 1 < run.questions.length ? go(run.index + 1) : finish());
  const awaitingGrade = !!(q && checked && q.type === "text" && !essay && run?.selfGrade[q.id] === undefined);

  // The answer box takes the focus on a new essay question (not on touch screens: no surprise keyboard).
  const essayRef = useRef<HTMLTextAreaElement>(null);
  const qid = q?.id;
  useEffect(() => {
    if (essay && !checked && window.matchMedia("(pointer: fine)").matches) essayRef.current?.focus({ preventScroll: true });
  }, [qid, essay, checked]);

  // Keys that do something now (they glow on the laptop keyboard).
  const live = useMemo(() => {
    if (!run) return featured ? ["Enter"] : [];
    if (run.finished) return ["Enter"];
    if (!q) return [];
    // While an essay is typed, Enter makes a new line in the box: no key of the laptop acts.
    if (essay) return checked ? ["Enter"] : [];
    if (q.type === "text") return checked ? (awaitingGrade ? ["I", "N"] : ["Enter"]) : ["Enter"];
    const keys = checked ? [] : q.options.map((o) => o.key);
    if (checked || picked.length) keys.push("Enter");
    return keys;
  }, [run, q, checked, picked.length, awaitingGrade, featured, essay]);

  useEffect(() => onLive(live), [live, onLive]);

  const handleKey = (k: string): boolean => {
    if (!run) {
      if (k === "Enter" && featured) {
        start(featured);
        return true;
      }
      return false;
    }
    if (run.finished) {
      if (k === "Enter") {
        start(run.test);
        return true;
      }
      return false;
    }
    if (!q) return false;
    if (awaitingGrade && (k === "I" || k === "N")) {
      grade(k === "I");
      return true;
    }
    if (k === "Enter") {
      if (!checked) {
        if (!canCheck) return false;
        check();
      } else if (!awaitingGrade) next();
      return true;
    }
    if (!checked && q.type !== "text") {
      const byDigit = /^[1-9]$/.test(k) ? q.options[Number(k) - 1]?.key : undefined;
      const key = byDigit ?? (q.options.some((o) => o.key === k) ? k : undefined);
      if (key) {
        toggle(key);
        return true;
      }
    }
    return false;
  };

  useImperativeHandle(ref, () => ({
    start: (id) => {
      const test = tests.find((t) => t.id === id);
      if (test) start(test);
    },
    key: handleKey,
    inView: () => visibleRef.current,
  }));

  const score = run ? run.questions.filter((x) => passed(run, x)).length : 0;
  const answered = run ? Object.keys(run.checked).length : 0;

  return (
    <div ref={rootRef} className="dk-os">
      <div className="dk-menubar">
        <span className="flex items-center gap-2 font-semibold">
          <Terminal className="h-3.5 w-3.5" aria-hidden="true" /> gamfOS <span className="font-normal text-zinc-400">· Kvíz</span>
        </span>
        <span className="flex items-center gap-3 text-zinc-300">
          <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
          <BatteryMedium className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">{clock}</span>
        </span>
      </div>

      <div className="dk-window">
        <div className="dk-titlebar">
          <span className="dk-dot bg-[#ff5f57]" aria-hidden="true" />
          <span className="dk-dot bg-[#febc2e]" aria-hidden="true" />
          <span className="dk-dot bg-[#28c840]" aria-hidden="true" />
          <span className="dk-win-title">
            kviz — {subject}
            {run ? ` — ${run.test.title}` : ""}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[214px_1fr]">
          {/* test list */}
          <nav aria-label="Tesztek" className="dk-scroll flex-none border-b border-white/5 md:border-b-0 md:border-r" data-lenis-prevent>
            <ul className="flex gap-1.5 overflow-x-auto p-2 md:flex-col md:gap-0.5 md:overflow-visible">
              {tests.map((test) => {
                const best = bests[test.id];
                const active = run?.test.id === test.id;
                return (
                  <li key={test.id} className="flex-none md:flex-auto">
                    <button
                      type="button"
                      onClick={() => start(test)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        active ? "bg-white/10 text-white" : "text-zinc-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {test.random ? <Shuffle className="h-3.5 w-3.5 flex-none text-[var(--accent)]" aria-hidden="true" /> : null}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{test.title}</span>
                        <span className="block text-[11px] text-zinc-500">
                          {test.random && test.random < test.questions.length ? `${test.random} véletlen` : `${test.questions.length} kérdés`}
                        </span>
                      </span>
                      {best !== undefined && (
                        <span
                          className={`flex-none rounded-md px-1.5 py-0.5 font-mono text-[10.5px] ${best >= 80 ? "bg-emerald-500/20 text-emerald-300" : best >= 50 ? "bg-amber-500/20 text-amber-200" : "bg-red-500/20 text-red-300"}`}
                          title="Legjobb eredményed"
                        >
                          {best}%
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* main */}
          <div ref={mainRef} className="dk-scroll min-h-0 flex-1" data-lenis-prevent>
            {!run && (
              <div className="p-5 sm:p-7">
                <p className="font-mono text-[12px] text-zinc-500">
                  csszabj@gamf:~/{slug}$ <span className="text-zinc-300">kviz --start</span>
                  <span className="dk-cursor" aria-hidden="true" />
                </p>
                <p className="mt-5 text-[22px] font-bold leading-tight sm:text-[26px]">{subject}</p>
                {tests.length ? (
                  <>
                    <p className="mt-1.5 text-[14px] text-zinc-400">
                      {tests.length} teszt · {total} kérdés. Válassz egyet, vagy indítsd ezt:
                    </p>
                    {featured && (
                      <button
                        type="button"
                        onClick={() => start(featured)}
                        className="group mt-5 flex w-full items-center gap-4 rounded-xl border border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] p-4 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--accent)_20%,transparent)]"
                      >
                        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--accent)] text-[#0b0a10]">
                          <Play className="h-5 w-5 translate-x-px" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[16px] font-bold">{featured.title}</span>
                          <span className="block text-[12.5px] text-zinc-400">{featured.subtitle}</span>
                        </span>
                        <span className="dk-kbd hidden sm:inline-block">Enter</span>
                      </button>
                    )}
                    <div className="mt-6 grid gap-2 text-[12.5px] text-zinc-400 sm:grid-cols-2">
                      <p>
                        <span className="dk-kbd">A</span>–<span className="dk-kbd">E</span> vagy <span className="dk-kbd">1</span>–<span className="dk-kbd">5</span> válasz
                      </p>
                      <p>
                        <span className="dk-kbd">Enter</span> ellenőrzés, aztán tovább
                      </p>
                      <p>
                        <span className="dk-kbd">I</span> / <span className="dk-kbd">N</span> szöveges kérdésnél: tudtam / nem
                      </p>
                      <p>
                        <span className="dk-kbd">←</span> <span className="dk-kbd">→</span> lapozás a könyvben
                      </p>
                      {hasEssays && (
                        <p className="sm:col-span-2">
                          Kifejtős kérdés: írd be a választ, <span className="dk-kbd">Ctrl</span> + <span className="dk-kbd">Enter</span>, és megkapod, hány %-os
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-[14px] text-zinc-400">Ehhez a tárgyhoz még nincs teszt.</p>
                )}
              </div>
            )}

            {run && q && (
              <div className="flex min-h-full flex-col p-4 sm:p-6">
                <div className="mb-3 flex items-center justify-between gap-3 text-[11.5px] text-zinc-400">
                  <span className="truncate font-mono">
                    {run.index + 1}/{run.questions.length} · {q.source}
                    {q.type === "multi" && " · több helyes válasz"}
                    {q.type === "text" && (essay ? " · kifejtős, %-os értékelés" : " · szöveges válasz")}
                  </span>
                  <span className="flex-none font-mono">
                    {answered} kész · <span className="text-emerald-300">{score} jó</span>
                  </span>
                </div>
                <div className="mb-5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${((run.index + 1) / run.questions.length) * 100}%` }} />
                </div>

                <h3 className="mb-4 text-[16px] font-semibold leading-relaxed sm:text-[17px]">
                  <Ink text={q.text} />
                </h3>

                {essay ? (
                  checked ? (
                    <EssayFeedback q={q} answer={typed} />
                  ) : (
                    <div>
                      <textarea
                        ref={essayRef}
                        value={typed}
                        onChange={(e) => write(q.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            check();
                          }
                        }}
                        rows={6}
                        spellCheck
                        lang="hu"
                        aria-label="A válaszod"
                        placeholder="Írd le a választ a saját szavaiddal…"
                        className="block w-full resize-y rounded-xl border border-white/15 bg-black/30 p-3 text-[14.5px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
                      />
                      <p className="mt-2 text-[12px] leading-relaxed text-zinc-500">
                        A gép {q.concepts?.length} kulcsfogalmat keres a válaszodban (szinonimákkal, ragozva, ékezet nélkül is), és ebből adja meg, hány százalékos.{" "}
                        <span className="whitespace-nowrap">
                          <span className="dk-kbd">Ctrl</span> + <span className="dk-kbd">Enter</span> ellenőrzés
                        </span>
                      </p>
                    </div>
                  )
                ) : q.type === "text" ? (
                  checked ? (
                    <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-[14px] leading-relaxed text-emerald-50">
                      <Ink text={q.options[0]?.text ?? ""} />
                    </div>
                  ) : (
                    <p className="text-[14px] text-zinc-400">Gondold végig a választ, aztán nézd meg a mintaválaszt.</p>
                  )
                ) : (
                  <ul className="space-y-2">
                    {q.options.map((o) => {
                      const isPicked = picked.includes(o.key);
                      const tone = !checked ? (isPicked ? " is-picked" : "") : o.correct ? " is-right" : isPicked ? " is-wrong" : " is-dim";
                      return (
                        <li key={o.key}>
                          <button type="button" onClick={() => toggle(o.key)} disabled={checked} aria-pressed={isPicked} className={`dk-opt${tone}`}>
                            <span className="dk-optkey">
                              {checked && o.correct ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : checked && isPicked ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : o.key}
                            </span>
                            <span className="pt-px">
                              <Ink text={o.text} />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {checked && (q.type !== "text" || q.explanation) && (
                  <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-[13.5px] leading-relaxed text-zinc-300">
                    {q.type !== "text" && (
                      <p className={`mb-1 font-semibold ${isRight(q, picked) ? "text-emerald-300" : "text-red-300"}`}>{isRight(q, picked) ? "Helyes!" : "Nem jó."}</p>
                    )}
                    {q.explanation && (
                      <p>
                        <span className="font-semibold text-zinc-100">Miért? </span>
                        <Ink text={q.explanation} />
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => go(Math.max(0, run.index - 1))} disabled={run.index === 0} className="dk-btn is-ghost">
                      Előző
                    </button>
                    {!checked ? (
                      <button type="button" onClick={check} disabled={!canCheck} className="dk-btn is-primary">
                        {q.type === "text" && !essay ? "Mintaválasz" : "Ellenőrzés"}{" "}
                        <span className="dk-kbd !border-black/30 !text-[#0b0a10]">{essay ? "Ctrl+Enter" : "Enter"}</span>
                      </button>
                    ) : awaitingGrade ? (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => grade(true)} className="dk-btn border border-emerald-400/50 bg-emerald-500/15 text-emerald-200">
                          Tudtam <span className="dk-kbd">I</span>
                        </button>
                        <button type="button" onClick={() => grade(false)} className="dk-btn border border-red-400/50 bg-red-500/15 text-red-200">
                          Nem tudtam <span className="dk-kbd">N</span>
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={next} className="dk-btn is-primary">
                        {run.index + 1 < run.questions.length ? "Következő" : "Eredmény"} <span className="dk-kbd !border-black/30 !text-[#0b0a10]">Enter</span>
                      </button>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1" aria-label="Kérdések">
                    {run.questions.map((x, i) => {
                      const done = run.checked[x.id];
                      const ok = passed(run, x);
                      return (
                        <button
                          key={x.id}
                          type="button"
                          onClick={() => go(i)}
                          aria-label={`${i + 1}. kérdés`}
                          aria-current={i === run.index ? "step" : undefined}
                          className={`h-6 min-w-6 rounded-md border px-1 font-mono text-[10.5px] transition-colors ${
                            i === run.index ? "border-[var(--accent)] text-white" : "border-white/10 text-zinc-500 hover:text-zinc-200"
                          } ${done ? (ok ? "bg-emerald-500/25 text-emerald-100" : "bg-red-500/25 text-red-100") : ""}`}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {run && run.finished && <Result run={run} score={score} onAgain={() => start(run.test)} onMissed={(qs) => start(run.test, qs)} onMenu={() => setRun(null)} />}
          </div>
        </div>
      </div>

      <div className="dk-dock">
        <button type="button" className="dk-dock-btn relative" onClick={onBook} aria-label="Vissza a könyvhöz" title="Könyv">
          <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
        <button type="button" className="dk-dock-btn relative is-active" onClick={() => setRun(null)} aria-label="Tesztek listája" title="Kvíz">
          <Terminal className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
        <Link href="/gamf" className="dk-dock-btn relative" aria-label="Tantárgyháló" title="Tantárgyháló">
          <MapIcon className="h-[18px] w-[18px]" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function Result({ run, score, onAgain, onMissed, onMenu }: { run: Run; score: number; onAgain: () => void; onMissed: (qs: Question[]) => void; onMenu: () => void }) {
  const total = run.questions.length;
  const percent = runPercent(run);
  const missed = run.questions.filter((x) => !passed(run, x));
  const essays = run.questions.some(isEssay);
  const r = 44;
  const c = 2 * Math.PI * r;
  const verdict = percent >= 85 ? "Ez megvan!" : percent >= 60 ? "Majdnem. A hibásakat nézd át még egyszer." : "Még gyakorolj: olvasd el a könyvben, aztán újra.";
  return (
    <div className="p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-6">
        <svg width="112" height="112" viewBox="0 0 112 112" className="flex-none" aria-hidden="true">
          <circle cx="56" cy="56" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          <circle
            cx="56"
            cy="56"
            r={r}
            fill="none"
            stroke={percent >= 60 ? "#34d399" : "#fbbf24"}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(c * percent) / 100} ${c}`}
            transform="rotate(-90 56 56)"
          />
          <text x="56" y="62" textAnchor="middle" fill="#fff" fontSize="22" fontWeight="700">
            {percent}%
          </text>
        </svg>
        <div>
          <p className="font-mono text-[11.5px] text-zinc-500">{run.test.title}</p>
          <p className="text-[26px] font-bold">
            {score} / {total}
          </p>
          {essays && <p className="text-[12.5px] text-zinc-500">válasz legalább {ESSAY_PASS}%-os · a kör a válaszok átlagos pontossága</p>}
          <p className="text-[13.5px] text-zinc-400">{verdict}</p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={onAgain} className="dk-btn is-primary">
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> {run.test.random && run.test.random < run.test.questions.length ? "Új kérdések" : "Újra"}
        </button>
        {missed.length > 0 && (
          <button type="button" onClick={() => onMissed(missed)} className="dk-btn is-ghost">
            Csak a hibásak ({missed.length})
          </button>
        )}
        <button type="button" onClick={onMenu} className="dk-btn is-ghost">
          Tesztek
        </button>
      </div>
      {missed.length > 0 && (
        <>
          <p className="mb-3 mt-8 text-[13px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Átnézendő</p>
          <ol className="space-y-3">
            {missed.map((x) => (
              <li key={x.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                <p className="mb-1 font-mono text-[10.5px] text-zinc-500">{x.source}</p>
                <p className="mb-2 text-[14px] font-semibold leading-relaxed">
                  <Ink text={x.text} />
                </p>
                {isEssay(x) && <EssayMissing q={x} answer={run.answers[x.id] ?? ""} />}
                <ul className="mb-1.5 space-y-0.5 text-[13px] text-emerald-300">
                  {(x.type === "text" ? x.options.slice(0, 1) : x.options.filter((o) => o.correct)).map((o) => (
                    <li key={o.key}>
                      ✓ {x.type === "text" ? "" : `${o.key}) `}
                      <Ink text={o.text} />
                    </li>
                  ))}
                </ul>
                {x.explanation && (
                  <p className="text-[12.5px] leading-relaxed text-zinc-400">
                    <Ink text={x.explanation} />
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

const TONE = (percent: number) =>
  percent >= 80
    ? { box: "border-emerald-400/40 bg-emerald-500/10", bar: "bg-emerald-400", text: "text-emerald-300", label: "Pontos válasz" }
    : percent >= ESSAY_PASS
      ? { box: "border-amber-400/40 bg-amber-500/10", bar: "bg-amber-400", text: "text-amber-200", label: "Részben jó" }
      : { box: "border-red-400/40 bg-red-500/10", bar: "bg-red-400", text: "text-red-300", label: "Hiányos" };

/** The checked essay: its percentage, which concepts it has, the answer with the matched words marked, the model answer. */
function EssayFeedback({ q, answer }: { q: Question; answer: string }) {
  const concepts = q.concepts ?? [];
  const result = scoreEssay(concepts, answer);
  const tone = TONE(result.percent);
  return (
    <div className="space-y-3">
      <div className={`rounded-xl border p-3.5 ${tone.box}`}>
        <div className="flex items-baseline justify-between gap-3">
          <p className={`text-[14px] font-semibold ${tone.text}`}>{tone.label}</p>
          <p className="font-mono text-[28px] font-bold leading-none tabular-nums">{result.percent}%</p>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full ${tone.bar} transition-[width] duration-500`} style={{ width: `${result.percent}%` }} />
        </div>
        <ul className="mt-3 space-y-1 text-[13px]" aria-label="Kulcsfogalmak">
          {concepts.map((c, i) => (
            <li key={c.label} className={`flex items-start gap-2 ${result.found[i] ? "text-zinc-100" : "text-zinc-500"}`}>
              <span className={`mt-px flex-none ${result.found[i] ? "text-emerald-300" : "text-red-300"}`} aria-label={result.found[i] ? "megvan" : "hiányzik"}>
                {result.found[i] ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <X className="h-3.5 w-3.5" aria-hidden="true" />}
              </span>
              <span className="flex-1">{c.label}</span>
              {c.weight > 1 && (
                <span className="flex-none font-mono text-[11px] text-zinc-400" title={`${c.weight}-szeres súllyal számít`}>
                  {c.weight}×
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">A válaszod</p>
        <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-zinc-200">
          {answerRuns(answer, result).map((r, i) =>
            r.hit ? (
              <mark key={i} className="rounded bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] px-0.5 text-white">
                {r.text}
              </mark>
            ) : (
              <span key={i}>{r.text}</span>
            ),
          )}
        </p>
      </div>
      <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3.5 text-[14px] leading-relaxed text-emerald-50">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-300/80">Mintaválasz</p>
        <Ink text={q.options[0]?.text ?? ""} />
      </div>
    </div>
  );
}

/** In the result list: an essay's percentage and the concepts it missed. */
function EssayMissing({ q, answer }: { q: Question; answer: string }) {
  const concepts = q.concepts ?? [];
  const result = scoreEssay(concepts, answer);
  const missing = concepts.filter((_, i) => !result.found[i]).map((c) => c.label);
  return (
    <p className={`mb-1.5 text-[12.5px] ${TONE(result.percent).text}`}>
      {result.percent}%{missing.length ? ` · hiányzott: ${missing.join("; ")}` : ""}
    </p>
  );
}
