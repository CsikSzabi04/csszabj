"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { BookOpen, ChevronLeft, ChevronRight, LampDesk, Laptop, ListTree, ScrollText, StickyNote, X } from "lucide-react";
import type { Block, BookData } from "../types";
import type { Accent } from "./accents";
import BlockView, { CodeLines, Ink, InkParagraphs } from "./BlockView";
import { useMedia, useStored, writeStored } from "./store";

/*
 * The book: the browser measures every block at the real page width, packs them into pages (code
 * listings are split by lines, headings stay with what follows), and the pages are shown as a
 * two-page spread (one page on narrow screens) that turns with a 3D leaf.
 */

export interface BookApi {
  flip(dir: 1 | -1): void;
  inView(): boolean;
  closeNote(): boolean;
  /** A solution note is open over the page (it takes the keyboard). */
  hasNote(): boolean;
}

type PageItem = { b: number; range?: [number, number] };
type Page = { kind: "title" } | { kind: "toc" } | { kind: "content"; ch: number; items: PageItem[]; scroll: boolean } | { kind: "end" };

interface Flat {
  block: Block;
  ch: number;
}

const COVER = -1;
const BLANK = -2;
const SAFETY = 6;

interface Props {
  data: BookData;
  accent: Accent;
  paper: "day" | "night";
  onPaper: (paper: "day" | "night") => void;
  onQuiz: (test: string) => void;
  onLaptop: () => void;
  ref?: Ref<BookApi>;
}

function paginate(flat: Flat[], heights: number[], code: Record<number, { chrome: number; lh: number }>, H: number): Page[] {
  const pages: Page[] = [{ kind: "title" }, { kind: "toc" }];
  let items: PageItem[] = [];
  let used = 0;
  let chapter = 0;
  // Figures that didn't fit float to the top of the next page while the text keeps flowing.
  let floating: number[] = [];
  const push = () => {
    if (items.length) pages.push({ kind: "content", ch: chapter, items, scroll: used > H + 2 });
    items = [];
    used = 0;
  };
  const placeFloating = () => {
    while (floating.length) {
      const f = floating[0];
      if (items.length && used + heights[f] > H) push();
      items.push({ b: f });
      used += heights[f];
      floating = floating.slice(1);
    }
  };
  const newPage = (ch: number) => {
    if (ch !== chapter && floating.length) {
      push();
      placeFloating();
    }
    push();
    chapter = ch;
    placeFloating();
  };
  const minHeight = (i: number) => {
    const f = flat[i];
    if (!f) return 0;
    if (f.block.k === "code") return code[i].chrome + Math.min(4, f.block.lines.length) * code[i].lh;
    return Math.min(heights[i], 90);
  };

  for (let i = 0; i < flat.length; i++) {
    const { block, ch } = flat[i];
    const h = heights[i];
    if (block.k === "chapter" || ch !== chapter) newPage(ch);
    if (block.k === "code") {
      const { chrome, lh } = code[i];
      const n = block.lines.length;
      let from = 0;
      while (from < n) {
        const rest = n - from;
        const fit = Math.floor((H - used - chrome) / lh);
        if (fit >= rest) {
          items.push({ b: i, range: from ? [from, n] : undefined });
          used += chrome + rest * lh;
          break;
        }
        // Split where the page ends when a good part fits and the tail isn't a few lonely lines;
        // otherwise start the listing on the next page (if it fits there whole).
        const wholeFits = chrome + rest * lh <= H;
        const goodSplit = fit >= 8 && rest - fit >= 4;
        if (items.length && (!goodSplit || fit < 6) && (wholeFits || fit < 6)) {
          newPage(ch);
          continue;
        }
        const take = Math.max(fit, 3);
        items.push({ b: i, range: [from, from + take] });
        used += chrome + take * lh;
        from += take;
        if (from < n) newPage(ch);
      }
      continue;
    }
    if (block.k === "figure" && items.length && used + h > H && h <= H) {
      floating.push(i);
      continue;
    }
    const need = block.k === "head" ? h + minHeight(i + 1) : h;
    if (used + need > H && items.length) newPage(ch);
    items.push({ b: i });
    used += h;
  }
  push();
  placeFloating();
  push();
  pages.push({ kind: "end" });
  return pages;
}

export default function Book({ data, accent, paper, onPaper, onQuiz, onLaptop, ref }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(false);

  const double = useMedia("(min-width: 1024px)", true);
  const mode = useStored("gamf-mode", "book") === "flow" ? "flow" : "book";
  const [view, setView] = useState(-1);
  const [anim, setAnim] = useState<{ to: number; dir: 1 | -1; fast: boolean } | null>(null);
  const [pages, setPages] = useState<Page[] | null>(null);
  const [measure, setMeasure] = useState<{ w: number; h: number } | null>(null);
  const [note, setNote] = useState<number | null>(null);
  // Where the reader was on the last visit (read once; it only matters after the pages are measured).
  const [saved] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return Number(localStorage.getItem(`gamf-book:${data.slug}`)) || null;
    } catch {
      return null;
    }
  });
  const [fontTick, setFontTick] = useState(0);
  const anchorRef = useRef(-1);
  // First visible page, and whether the last page is showing (for re-pagination off the content pages).
  const placeRef = useRef({ first: -1, atEnd: false });
  const reduced = useRef(false);

  const flat = useMemo<Flat[]>(() => {
    const out: Flat[] = [];
    data.chapters.forEach((chapter, ch) => {
      out.push({ block: { k: "chapter", n: ch + 1, title: chapter.title }, ch });
      for (const block of chapter.blocks) out.push({ block, ch });
    });
    return out;
  }, [data]);

  /* ---------- geometry: one or two pages, and the page body size ---------- */

  useEffect(() => {
    reduced.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    const probe = probeRef.current;
    if (!probe || mode !== "book") return;
    let timer = 0;
    const read = () => {
      const w = Math.floor(probe.clientWidth);
      const h = Math.floor(probe.clientHeight);
      if (w > 0 && h > 0) setMeasure((m) => (m && m.w === w && m.h === h ? m : { w, h }));
    };
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 120);
    });
    ro.observe(probe);
    document.fonts.ready.then(read);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [mode, double]);

  // Fonts used only inside the measured blocks (code, handwriting) load late: measure again then.
  useEffect(() => {
    const bump = () => setFontTick((t) => t + 1);
    document.fonts.addEventListener("loadingdone", bump);
    return () => document.fonts.removeEventListener("loadingdone", bump);
  }, []);

  // Measure every block at the page width, then paginate. Keeps the reader on the same block.
  useLayoutEffect(() => {
    const box = measureRef.current;
    if (!measure || !box) return;
    // Set the width here as well: the measuring layer must have the page width at this very moment.
    box.style.width = `${measure.w}px`;
    const heights: number[] = [];
    const code: Record<number, { chrome: number; lh: number }> = {};
    box.querySelectorAll<HTMLElement>(":scope > [data-i]").forEach((el) => {
      const i = Number(el.dataset.i);
      heights[i] = el.getBoundingClientRect().height;
      const block = flat[i].block;
      if (block.k === "code") {
        const src = el.querySelector<HTMLElement>(".dk-code-src");
        const lh = src ? parseFloat(getComputedStyle(src).lineHeight) || 18 : 18;
        code[i] = { lh, chrome: heights[i] - block.lines.length * lh };
      }
    });
    const next = paginate(flat, heights, code, measure.h - SAFETY);
    const anchor = anchorRef.current;
    setPages(next);
    // At the end of the book: stay there. Off the content pages (title, contents): keep that page.
    const { first, atEnd } = placeRef.current;
    let p = atEnd ? next.length - 1 : Math.min(Math.max(first, 0), next.length - 1);
    if (!atEnd && anchor >= 0) {
      p = 2;
      next.forEach((pg, idx) => {
        if (pg.kind === "content" && pg.items[0].b <= anchor) p = idx;
      });
    }
    setView((v) => (v < 0 ? v : double ? Math.floor(p / 2) : p));
  }, [measure, flat, double, fontTick]);

  /* ---------- navigation ---------- */

  const pageCount = pages?.length ?? 2;
  const maxView = double ? Math.ceil(pageCount / 2) - 1 : pageCount - 1;

  const go = useCallback(
    (to: number, instant = false) => {
      const target = Math.max(-1, Math.min(to, maxView));
      if (anim || target === view) return;
      if (instant || reduced.current || mode !== "book") {
        setView(target);
        return;
      }
      setAnim({ to: target, dir: target > view ? 1 : -1, fast: Math.abs(target - view) > 1 });
    },
    [anim, view, maxView, mode],
  );

  const pageToView = useCallback((p: number) => (double ? Math.floor(p / 2) : p), [double]);

  // The cover opens by itself once per tab session.
  useEffect(() => {
    let opened = false;
    try {
      opened = sessionStorage.getItem(`gamf-open:${data.slug}`) === "1";
      sessionStorage.setItem(`gamf-open:${data.slug}`, "1");
    } catch {}
    const instant = opened || reduced.current;
    const t = window.setTimeout(() => (instant ? setView(0) : setAnim({ to: 0, dir: 1, fast: false })), instant ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [data.slug]);

  // Remember where the reader is (first block on the visible pages).
  const firstPage = view < 0 ? -1 : double ? view * 2 : view;
  useEffect(() => {
    if (!pages || firstPage < 0) return;
    placeRef.current = { first: firstPage, atEnd: firstPage + (double ? 2 : 1) >= pages.length };
    const visible = [pages[firstPage], pages[firstPage + (double ? 1 : 0)]].find((p) => p?.kind === "content");
    anchorRef.current = visible && visible.kind === "content" ? visible.items[0].b : -1;
    if (anchorRef.current > 0) {
      try {
        localStorage.setItem(`gamf-book:${data.slug}`, String(anchorRef.current));
      } catch {}
      // (plain write: the bookmark ribbon keeps pointing at the position of the last visit)
    }
  }, [firstPage, pages, double, data.slug]);

  const savedPage = useMemo(() => {
    if (!pages || saved == null) return null;
    let p: number | null = null;
    pages.forEach((pg, idx) => {
      if (pg.kind === "content" && pg.items[0].b <= saved) p = idx;
    });
    return p;
  }, [pages, saved]);

  useImperativeHandle(
    ref,
    () => ({
      flip: (dir) => go(view + dir),
      inView: () => visibleRef.current && mode === "book" && note === null,
      closeNote: () => {
        if (note === null) return false;
        setNote(null);
        return true;
      },
      hasNote: () => note !== null,
    }),
    [go, view, mode, note],
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => (visibleRef.current = entry.intersectionRatio > 0.25), { threshold: [0, 0.25, 0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /* ---------- page rendering ---------- */

  const chapterStart = useMemo(() => {
    const starts: number[] = [];
    pages?.forEach((p, idx) => {
      if (p.kind === "content" && starts[p.ch] === undefined) starts[p.ch] = idx;
    });
    return starts;
  }, [pages]);

  const folio = (idx: number) => idx - 1;
  const Icon = accent.icon;

  const renderCover = () => (
    <div className="dk-cover" onClick={() => view < 0 && go(0)}>
      <div className="dk-cover-hinge" />
      <div className="dk-cover-frame" />
      <div className="relative flex h-full flex-col items-center justify-center px-14 pl-20 text-center">
        <p className="dk-foil mb-6 text-[11px] font-semibold uppercase tracking-[0.35em]">{data.kicker}</p>
        <Icon className="dk-cover-icon mb-6 h-14 w-14" strokeWidth={1.2} aria-hidden="true" />
        <p className="dk-foil font-[family-name:var(--font-book)] text-[clamp(26px,3vw,40px)] font-extrabold leading-[1.1]">{data.title}</p>
        <div className="my-6 h-px w-24 bg-[rgba(232,200,120,0.6)]" />
        <p className="dk-foil text-[12px] tracking-[0.25em]">CSSZABJ.HU / GAMF</p>
      </div>
      {view < 0 && !anim && (
        <p className="absolute bottom-10 left-0 right-0 text-center text-[11px] uppercase tracking-[0.3em] text-[rgba(246,220,150,0.7)]">kattints a kinyitáshoz</p>
      )}
    </div>
  );

  const renderTitle = () => (
    <div className="flex h-full flex-col">
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--mark)]">{data.kicker}</p>
      <h1 className="font-[family-name:var(--font-book)] text-[clamp(26px,2.6vw,36px)] font-extrabold leading-[1.1] tracking-tight">{data.title}</h1>
      <div className="dk-ornament mb-4" aria-hidden="true">
        <Icon className="h-4 w-4" />
      </div>
      <div className="dk-text min-h-0 flex-1 overflow-y-auto pr-1 text-[14px]" data-lenis-prevent>
        <InkParagraphs text={data.intro} />
        <ul className="mt-6 space-y-2.5 font-[family-name:var(--font-inter)] text-[12.5px] leading-snug text-[var(--ink-soft)]">
          <li className="flex items-start gap-3">
            <BookOpen className="mt-px h-4 w-4 flex-none text-[var(--mark)]" aria-hidden="true" />
            <span>
              Lapozás a <b>←</b> <b>→</b> gombokkal, a lap sarkára kattintva vagy elhúzással; a jobb szélen lévő fülekkel fejezetre ugrasz.
            </span>
          </li>
          {data.solutions.length > 0 && (
            <li className="flex items-start gap-3">
              <StickyNote className="mt-px h-4 w-4 flex-none text-[var(--mark)]" aria-hidden="true" />
              <span>A feladatok megoldása a sárga cetlin van: előbb próbáld meg egyedül.</span>
            </li>
          )}
          <li className="flex items-start gap-3">
            <Laptop className="mt-px h-4 w-4 flex-none text-[var(--mark)]" aria-hidden="true" />
            <span>A tesztek a könyv alatti laptopon futnak; a legjobb eredményedet megjegyzi.</span>
          </li>
          <li className="flex items-start gap-3">
            <LampDesk className="mt-px h-4 w-4 flex-none text-[var(--mark)]" aria-hidden="true" />
            <span>Este kapcsold át éjszakai lapra; a könyv megjegyzi, hol tartasz.</span>
          </li>
        </ul>
      </div>
      <div className="mt-4 border-t border-[var(--rule)] pt-3">
        <p className="text-[11.5px] uppercase tracking-[0.14em] text-[var(--ink-soft)]">{data.stats.join(" · ")}</p>
        {data.sources.length > 0 && (
          <p className="mt-2 text-[12.5px] text-[var(--ink-soft)]">
            Forrás:{" "}
            {data.sources.map((s, i) => (
              <span key={s.href}>
                {i > 0 && ", "}
                <a href={s.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--mark)] underline decoration-dotted underline-offset-2">
                  {s.label}
                </a>
              </span>
            ))}
          </p>
        )}
      </div>
    </div>
  );

  const renderToc = () => (
    <div className="flex h-full flex-col">
      <h2 className="mb-4 font-[family-name:var(--font-book)] text-[24px] font-bold">Tartalom</h2>
      <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1" data-lenis-prevent>
        {data.chapters.map((chapter, ch) => {
          const start = chapterStart[ch];
          return (
            <li key={ch}>
              <button
                type="button"
                onClick={() => start !== undefined && go(pageToView(start))}
                disabled={start === undefined}
                className="group flex w-full items-baseline gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-[var(--code-bg)]"
              >
                <span className="w-6 flex-none font-[family-name:var(--font-code)] text-[11.5px] text-[var(--mark)]">{String(ch + 1).padStart(2, "0")}</span>
                <span className="font-[family-name:var(--font-book)] text-[14.5px] leading-snug group-hover:text-[var(--mark)]">{chapter.title}</span>
                <span className="mb-1 min-w-4 flex-1 border-b border-dotted border-[var(--ink-faint)] opacity-50" />
                <span className="flex-none font-[family-name:var(--font-book)] text-[13px] tabular-nums text-[var(--ink-soft)]">
                  {start === undefined ? "…" : folio(start)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {savedPage !== null && savedPage > 2 && (
        <button
          type="button"
          onClick={() => go(pageToView(savedPage))}
          className="mt-3 self-start rounded-md px-1.5 py-1 text-[12.5px] font-semibold text-[var(--mark)] hover:bg-[var(--code-bg)]"
        >
          ↳ Folytatás ott, ahol abbahagytad: {folio(savedPage)}. oldal
        </button>
      )}
    </div>
  );

  const renderEnd = () => (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <Icon className="mb-5 h-10 w-10 text-[var(--mark)]" strokeWidth={1.3} aria-hidden="true" />
      <p className="font-[family-name:var(--font-book)] text-[26px] font-bold">Vége</p>
      <p className="mt-2 max-w-[30ch] text-[14px] text-[var(--ink-soft)]">Most jöhet a gyakorlás: a tesztek a laptopon futnak, rögtön a könyv alatt.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onLaptop} className="rounded-full bg-[var(--mark)] px-4 py-2 text-[13px] font-semibold text-[var(--paper)]">
          Irány a laptop ↓
        </button>
        <button type="button" onClick={() => go(0)} className="rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] font-semibold">
          Vissza a tartalomhoz
        </button>
      </div>
    </div>
  );

  const page = (idx: number | null, side: "left" | "right", interactive = true): ReactNode => {
    if (idx === null) return null;
    if (idx === COVER) return renderCover();
    const pg = idx >= 0 && pages ? pages[idx] : idx === 0 ? { kind: "title" as const } : idx === 1 ? { kind: "toc" as const } : undefined;
    const sideClass = double ? (side === "left" ? "is-left" : "is-right") : "is-right";
    if (!pg || idx === BLANK) {
      return <div className={`dk-page ${sideClass} ${idx === BLANK ? "dk-paper-noise is-blank" : "dk-endpaper"}`} />;
    }
    const chapter = pg.kind === "content" ? data.chapters[pg.ch] : null;
    const runhead =
      pg.kind === "title" ? "" : pg.kind === "toc" ? "Tartalom" : pg.kind === "end" ? data.title : side === "left" && double ? data.title : (chapter?.title ?? "");
    return (
      <div className={`dk-page dk-paper-noise ${sideClass}`} inert={!interactive || undefined}>
        {runhead ? (
          <div className="dk-runhead">
            {side === "left" && double ? (
              <>
                <span>{runhead}</span>
                <span>{pg.kind === "content" ? String(pg.ch + 1).padStart(2, "0") : ""}</span>
              </>
            ) : (
              <>
                <span>{pg.kind === "content" ? String(pg.ch + 1).padStart(2, "0") : ""}</span>
                <span>{runhead}</span>
              </>
            )}
          </div>
        ) : (
          <div className="h-2" />
        )}
        <div className={`dk-page-body dk-text${pg.kind === "content" && pg.scroll ? " is-scroll" : ""}`} data-lenis-prevent={pg.kind === "content" && pg.scroll ? true : undefined}>
          {pg.kind === "title" && renderTitle()}
          {pg.kind === "toc" && renderToc()}
          {pg.kind === "end" && renderEnd()}
          {pg.kind === "content" &&
            pg.items.map((it) => (
              <BlockView key={`${it.b}-${it.range?.[0] ?? 0}`} block={flat[it.b].block} range={it.range} onSolution={setNote} onQuiz={onQuiz} />
            ))}
        </div>
        <div className="dk-folio">
          {pg.kind === "content" || pg.kind === "end" ? (
            <span className={`w-full ${double ? (side === "left" ? "text-left" : "text-right") : "text-center"}`}>{folio(idx)}</span>
          ) : (
            <span />
          )}
        </div>
        {interactive && view >= 0 && (
          <>
            {(!double || side === "right") && view < maxView && (
              <button type="button" className="dk-corner is-next" aria-label="Következő oldal" onClick={() => go(view + 1)} />
            )}
            {(!double || side === "left") && view > 0 && (
              <button type="button" className="dk-corner is-prev" aria-label="Előző oldal" onClick={() => go(view - 1)} />
            )}
          </>
        )}
      </div>
    );
  };

  // Which page goes where (double: left / right slot, single: one slot).
  const leftOf = (v: number): number | null => (v < 0 ? null : 2 * v);
  const rightOf = (v: number): number => (v < 0 ? COVER : 2 * v + 1 < pageCount ? 2 * v + 1 : BLANK);
  const oneOf = (v: number): number => (v < 0 ? COVER : v);

  let slotLeft: number | null = null;
  let slotRight: number | null = null;
  let leafFront: number | null = null;
  let leafBack: number | null = null;
  if (double) {
    if (!anim) {
      slotLeft = leftOf(view);
      slotRight = rightOf(view);
    } else if (anim.dir === 1) {
      slotLeft = leftOf(view);
      slotRight = rightOf(anim.to);
      leafFront = rightOf(view);
      leafBack = leftOf(anim.to);
    } else {
      slotLeft = leftOf(anim.to);
      slotRight = rightOf(view);
      leafFront = rightOf(anim.to);
      leafBack = leftOf(view);
    }
  } else if (!anim) {
    slotRight = oneOf(view);
  } else if (anim.dir === 1) {
    slotRight = oneOf(anim.to);
    leafFront = oneOf(view);
    leafBack = BLANK;
  } else {
    slotRight = oneOf(view);
    leafFront = oneOf(anim.to);
    leafBack = BLANK;
  }

  const closed = (anim ? anim.to : view) < 0;
  const progress = maxView > 0 ? Math.max(0, view) / maxView : 0;
  const currentChapter = (() => {
    if (!pages || view < 0) return -1;
    for (const idx of double ? [2 * view + 1, 2 * view] : [view]) {
      const p = pages[idx];
      if (p?.kind === "content") return p.ch;
    }
    return -1;
  })();

  // Touch swipe to turn pages.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipeStart = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || (e.target as HTMLElement).closest(".dk-code-src, .is-scroll")) return;
    touch.current = { x: e.clientX, y: e.clientY };
  };
  const swipeEnd = (e: React.PointerEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.clientX - t.x;
    if (Math.abs(dx) > 55 && Math.abs(e.clientY - t.y) < 60) go(view + (dx < 0 ? 1 : -1));
  };

  const style = {
    "--cover-a": accent.cover[0],
    "--cover-b": accent.cover[1],
    "--accent": accent.accent,
    "--accent-ink": accent.ink,
  } as CSSProperties;

  const solution = note !== null ? data.solutions[note] : null;

  return (
    <div ref={rootRef} className={`dk-book${double ? "" : " dk-single"}`} data-paper={paper} style={style}>
      {mode === "book" ? (
        <div className="px-[14px] lg:pr-[58px]">
          <div className="dk-book-stage" data-closed={closed} onPointerDown={swipeStart} onPointerUp={swipeEnd}>
            <div className={`dk-board is-left${closed ? " is-hidden" : ""}`} />
            <div className="dk-board is-right" />
            <div className="dk-stack is-left" style={{ height: closed ? 0 : 3 + progress * 9 }} />
            <div className="dk-stack is-right" style={{ height: closed ? 10 : 3 + (1 - progress) * 9 }} />

            {double && !closed && pages && data.chapters.length <= 18 && (
              <div className="dk-tabs" aria-label="Fejezetek">
                {data.chapters.map((chapter, ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="dk-tab"
                    aria-current={ch === currentChapter}
                    style={{ "--tab": `color-mix(in srgb, ${accent.accent} ${100 - (ch % 3) * 18}%, #fff)` } as CSSProperties}
                    onClick={() => chapterStart[ch] !== undefined && go(pageToView(chapterStart[ch]))}
                  >
                    {String(ch + 1).padStart(2, "0")}
                    <span className="dk-tab-tip">{chapter.title}</span>
                  </button>
                ))}
              </div>
            )}

            {savedPage !== null && savedPage > 2 && !closed && pageToView(savedPage) !== view && (
              <button
                type="button"
                className="dk-ribbon"
                style={{ right: double ? "18%" : "12%" }}
                onClick={() => go(pageToView(savedPage))}
                aria-label={`Könyvjelző: ${folio(savedPage)}. oldal`}
                title={`Ott tartottál: ${folio(savedPage)}. oldal`}
              />
            )}

            <div className="dk-spread">
              {/* probe: the size of a page body, for the measuring pass */}
              <div className="dk-slot is-right" aria-hidden="true" style={{ visibility: "hidden", pointerEvents: "none" }}>
                <div className={`dk-page ${double ? "is-right" : "is-right"}`}>
                  <div className="dk-runhead">
                    <span>.</span>
                  </div>
                  <div className="dk-page-body dk-measure" ref={probeRef} />
                  <div className="dk-folio">
                    <span>1</span>
                  </div>
                </div>
              </div>

              {double && <div className="dk-slot is-left">{page(slotLeft, "left", !anim)}</div>}
              <div className="dk-slot is-right">{page(slotRight, "right", !anim)}</div>

              {anim && (
                <div
                  key={`${view}-${anim.to}`}
                  className={`dk-leaf ${anim.dir === 1 ? "is-next" : "is-prev"}${anim.fast ? " is-fast" : ""}`}
                  onAnimationEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    setView(anim.to);
                    setAnim(null);
                  }}
                >
                  <div className="dk-face">{page(leafFront, "right", false)}</div>
                  <div className="dk-face is-back">{page(leafBack, "left", false)}</div>
                </div>
              )}
            </div>

            {solution && (
              <div className="dk-note-layer" onClick={() => setNote(null)} role="presentation">
                <div
                  className="dk-note"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Megoldás: ${solution.title}`}
                  onClick={(e) => e.stopPropagation()}
                  data-lenis-prevent
                >
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setNote(null)}
                    className="absolute right-3 top-3 rounded-full p-1.5 text-[#5a4a10] hover:bg-black/10"
                    aria-label="Bezárás"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <p className="dk-hand text-[30px] leading-none">Megoldás</p>
                  <p className="mb-4 mt-1 pr-8 font-[family-name:var(--font-book)] text-[15px] font-bold">
                    <Ink text={solution.title} />
                  </p>
                  <div className="dk-text text-[14.5px]">
                    <InkParagraphs text={solution.text} />
                    {solution.code && (
                      <div className="mt-4">
                        <CodeLines lines={solution.code.lines} lang={solution.code.lang} total={solution.code.lines.length} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* measuring pass: every block at the page width, invisible */}
          {measure && (
            <div aria-hidden="true" inert style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden", visibility: "hidden", pointerEvents: "none" }}>
              <div ref={measureRef} className="dk-text dk-measure" style={{ width: measure.w }}>
                {flat.map((f, i) => (
                  <div key={i} data-i={i}>
                    <BlockView block={f.block} ghost />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <Flow data={data} flat={flat} onSolution={setNote} onQuiz={onQuiz} note={solution} onCloseNote={() => setNote(null)} Icon={Icon} />
      )}

      {/* toolbar */}
      <div className="dk-toolbar">
        {mode === "book" && (
          <>
            <button type="button" className="dk-tool" onClick={() => go(view - 1)} disabled={view <= -1 || !!anim} aria-label="Előző oldal">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <label className="flex items-center gap-3 text-[12.5px] text-zinc-400">
              <span className="sr-only">Oldal</span>
              <input
                type="range"
                className="dk-range"
                min={0}
                max={Math.max(0, maxView)}
                value={Math.max(0, view)}
                onChange={(e) => go(Number(e.target.value), true)}
                disabled={!pages}
              />
              <span className="min-w-[92px] tabular-nums">
                {view < 0
                  ? "Borító"
                  : firstPage < 2
                    ? firstPage === 0 && !double
                      ? "Címlap"
                      : "Tartalom"
                    : double
                      ? `${folio(2 * view)}–${Math.min(folio(2 * view + 1), folio(pageCount - 1))}. / ${folio(pageCount - 1)}`
                      : `${folio(view)}. / ${folio(pageCount - 1)}`}
              </span>
            </label>
            <button type="button" className="dk-tool" onClick={() => go(view + 1)} disabled={view >= maxView || !!anim} aria-label="Következő oldal">
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" className="dk-tool" onClick={() => go(double ? 0 : 1)}>
              <ListTree className="h-4 w-4" aria-hidden="true" /> Tartalom
            </button>
          </>
        )}
        <button type="button" className="dk-tool" aria-pressed={paper === "night"} onClick={() => onPaper(paper === "day" ? "night" : "day")}>
          <LampDesk className="h-4 w-4" aria-hidden="true" /> {paper === "day" ? "Éjszakai lap" : "Nappali lap"}
        </button>
        <button
          type="button"
          className="dk-tool"
          onClick={() => writeStored("gamf-mode", mode === "book" ? "flow" : "book")}
        >
          {mode === "book" ? <ScrollText className="h-4 w-4" aria-hidden="true" /> : <BookOpen className="h-4 w-4" aria-hidden="true" />}
          {mode === "book" ? "Folyó szöveg" : "Lapozós könyv"}
        </button>
      </div>
      {mode === "book" && (
        <p className="mt-3 text-center text-[11.5px] text-zinc-500">
          <span className="dk-kbd">←</span> <span className="dk-kbd">→</span> lapozás · kattints a lap sarkára · mobilon húzd el
        </p>
      )}
    </div>
  );
}

/** Everything on one long sheet: searchable with Ctrl+F, easy to scroll on a phone. */
function Flow({
  data,
  flat,
  onSolution,
  onQuiz,
  note,
  onCloseNote,
  Icon,
}: {
  data: BookData;
  flat: Flat[];
  onSolution: (id: number) => void;
  onQuiz: (test: string) => void;
  note: BookData["solutions"][number] | null;
  onCloseNote: () => void;
  Icon: Accent["icon"];
}) {
  const byChapter = useMemo(() => {
    const out: { i: number; block: Block }[][] = data.chapters.map(() => []);
    flat.forEach((f, i) => out[f.ch].push({ i, block: f.block }));
    return out;
  }, [data, flat]);

  return (
    <div className="dk-flow dk-paper-noise">
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--mark)]">{data.kicker}</p>
      <h1 className="font-[family-name:var(--font-book)] text-[clamp(28px,4vw,42px)] font-extrabold leading-[1.1] tracking-tight">{data.title}</h1>
      <div className="dk-ornament mb-4" aria-hidden="true">
        <Icon className="h-4 w-4" />
      </div>
      <div className="dk-text">
        <InkParagraphs text={data.intro} />
      </div>
      <nav aria-label="Tartalom" className="mt-8 rounded-lg border border-[var(--rule)] p-4">
        <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[var(--ink-faint)]">Tartalom</p>
        <ol className="grid gap-1 sm:grid-cols-2">
          {data.chapters.map((c, ch) => (
            <li key={ch}>
              <a href={`#fejezet-${ch + 1}`} className="font-[family-name:var(--font-book)] text-[14px] hover:text-[var(--mark)]">
                <span className="mr-2 font-[family-name:var(--font-code)] text-[11.5px] text-[var(--mark)]">{String(ch + 1).padStart(2, "0")}</span>
                {c.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {byChapter.map((blocks, ch) => (
        <section key={ch} id={`fejezet-${ch + 1}`} className="dk-flow-chapter dk-text">
          {blocks.map(({ i, block }) => (
            <BlockView key={i} block={block} onSolution={onSolution} onQuiz={onQuiz} />
          ))}
        </section>
      ))}
      {note && (
        <div className="fixed inset-0 z-[60]">
          <div className="dk-note-layer" onClick={onCloseNote} role="presentation" style={{ inset: 0 }}>
            <div className="dk-note" role="dialog" aria-modal="true" aria-label={`Megoldás: ${note.title}`} onClick={(e) => e.stopPropagation()} data-lenis-prevent>
              <button type="button" autoFocus onClick={onCloseNote} className="absolute right-3 top-3 rounded-full p-1.5 text-[#5a4a10] hover:bg-black/10" aria-label="Bezárás">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
              <p className="dk-hand text-[30px] leading-none">Megoldás</p>
              <p className="mb-4 mt-1 pr-8 font-[family-name:var(--font-book)] text-[15px] font-bold">
                <Ink text={note.title} />
              </p>
              <div className="dk-text text-[14.5px]">
                <InkParagraphs text={note.text} />
                {note.code && (
                  <div className="mt-4">
                    <CodeLines lines={note.code.lines} lang={note.code.lang} total={note.code.lines.length} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
