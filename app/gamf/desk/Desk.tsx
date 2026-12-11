"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { BookData, Test } from "../types";
import { accentFor } from "./accents";
import Book, { type BookApi } from "./Book";
import Laptop from "./Laptop";
import QuizApp, { type QuizApi } from "./QuizApp";
import { useStored, writeStored } from "./store";

/*
 * The study desk: the book on top, the laptop with the tests under it. Owns the keyboard: arrows turn
 * the pages (while the book is on screen), letters / digits / Enter drive the quiz (while the laptop is).
 */

const KEY_MAP: Record<string, string> = { Enter: "Enter", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight" };

function normalizeKey(key: string): string | null {
  if (KEY_MAP[key]) return KEY_MAP[key];
  if (/^[a-zA-Z0-9]$/.test(key)) return key.toUpperCase();
  return null;
}

/** children: extra sections under the laptop (e.g. the subject's assignment decks). */
export default function Desk({ book, tests, children }: { book: BookData; tests: Test[]; children?: ReactNode }) {
  const accent = accentFor(book.slug);
  const bookApi = useRef<BookApi>(null);
  const quizApi = useRef<QuizApi>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const laptopRef = useRef<HTMLDivElement>(null);
  const paper = useStored("gamf-paper", "day") === "night" ? "night" : "day";
  const [quizLive, setQuizLive] = useState<string[]>([]);
  const [pressed, setPressed] = useState<string | null>(null);
  const pressTimer = useRef(0);

  const changePaper = (next: "day" | "night") => writeStored("gamf-paper", next);

  const flash = useCallback((key: string) => {
    setPressed(key);
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setPressed(null), 170);
  }, []);

  const dispatch = useCallback((key: string, fromKeyboard: boolean): boolean => {
    if (key === "ArrowLeft" || key === "ArrowRight") {
      if (fromKeyboard && !bookApi.current?.inView()) return false;
      bookApi.current?.flip(key === "ArrowLeft" ? -1 : 1);
      return true;
    }
    if (fromKeyboard && !quizApi.current?.inView()) return false;
    return quizApi.current?.key(key) ?? false;
  }, []);

  // The element that last got focus from a mouse / touch press. A click leaves the focus on the clicked
  // button, and a later Enter must drive the quiz, not click that button (an answer, a test) again.
  const pointerFocus = useRef<Element | null>(null);
  useEffect(() => {
    let pressing = false;
    const down = () => (pressing = true);
    const up = () => (pressing = false);
    const focusIn = (e: FocusEvent) => (pointerFocus.current = pressing ? (e.target as Element) : null);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("focusin", focusIn);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("focusin", focusIn);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      // Typing fields keep every key; the page slider keeps its arrows.
      if (target?.closest("textarea, select, [contenteditable='true'], input:not([type='range'])")) return;
      if (target instanceof HTMLInputElement && e.key.startsWith("Arrow")) return;
      if (e.key === "Escape") {
        if (bookApi.current?.closeNote()) e.preventDefault();
        return;
      }
      if (bookApi.current?.hasNote()) return;
      // Enter on a button reached with Tab is that button's own click.
      const focused = target?.closest("button, a, summary");
      if (e.key === "Enter" && focused && focused !== pointerFocus.current) return;
      const key = normalizeKey(e.key);
      if (key && dispatch(key, true)) {
        e.preventDefault();
        flash(key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, flash]);

  const startTest = useCallback((id: string) => {
    quizApi.current?.start(id);
    laptopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const toLaptop = useCallback(() => laptopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  const toBook = useCallback(() => bookRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), []);

  const live = ["ArrowLeft", "ArrowRight", ...quizLive];

  return (
    <div
      className="dk-room min-h-screen px-3 pb-28 pt-28 text-white sm:px-6 md:pt-32"
      data-paper={paper}
      style={{ "--accent": accent.accent, "--cover-a": accent.cover[0], "--cover-b": accent.cover[1] } as CSSProperties}
    >
      <div className="dk-lamp-light" aria-hidden="true" />
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-9 flex items-center justify-between gap-4">
          <Link href="/gamf" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Tantárgyháló
          </Link>
          <p className="font-mono text-xs tracking-[0.2em] text-[var(--accent)]">~/gamf/{book.slug}</p>
        </div>
        <h1 className="sr-only">{book.title}</h1>

        <div ref={bookRef} className="scroll-mt-28">
          <Book data={book} accent={accent} paper={paper} onPaper={changePaper} onQuiz={startTest} onLaptop={toLaptop} ref={bookApi} />
        </div>

        <section ref={laptopRef} aria-label="Tesztek a laptopon" className="mx-auto mt-24 max-w-[1140px] scroll-mt-6">
          <p className="mb-5 text-center text-[11px] uppercase tracking-[0.32em] text-zinc-500">a laptopon futnak a tesztek</p>
          <Laptop live={live} pressed={pressed} onKey={(key) => dispatch(key, false) && flash(key)}>
            <QuizApp tests={tests} slug={book.slug} subject={book.title} onLive={setQuizLive} onBook={toBook} ref={quizApi} />
          </Laptop>
        </section>

        {children && <div className="mx-auto mt-28 max-w-[1000px]">{children}</div>}
      </div>
    </div>
  );
}
