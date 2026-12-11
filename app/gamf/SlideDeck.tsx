"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import type { Slide } from "./types";

/*
 * Viewer of one assignment deck: the current slide large, a thumbnail strip under it.
 * Arrow keys (while the viewer has focus), the buttons, a swipe or a thumbnail change the slide;
 * the slides are pre-optimized WebP files, so the large one is served as is and only its
 * neighbours are fetched ahead. Arrow keys are marked handled, so page-level shortcuts skip them.
 */

const SWIPE_PX = 40;

export default function SlideDeck({ title, slides, width, height }: { title: string; slides: Slide[]; width: number; height: number }) {
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLOListElement>(null);
  const swipeX = useRef<number | null>(null);
  const last = slides.length - 1;

  const go = useCallback((next: number) => setIndex(Math.max(0, Math.min(last, next))), [last]);

  // Fetch the neighbours ahead, so stepping through the deck doesn't wait for the network.
  useEffect(() => {
    for (const i of [index - 1, index + 1]) {
      if (i >= 0 && i <= last) new window.Image().src = slides[i].src;
    }
  }, [index, last, slides]);

  // Keep the active thumbnail in view; only the strip scrolls, never the page.
  useEffect(() => {
    const strip = stripRef.current;
    const thumb = strip?.children[index] as HTMLElement | undefined;
    if (!strip || !thumb) return;
    const left = thumb.offsetLeft - strip.clientWidth / 2 + thumb.clientWidth / 2;
    strip.scrollTo({ left, behavior: "smooth" });
  }, [index]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    go(target);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") swipeX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (swipeX.current === null) return;
    const dx = e.clientX - swipeX.current;
    swipeX.current = null;
    if (Math.abs(dx) >= SWIPE_PX) go(index + (dx < 0 ? 1 : -1));
  };

  const slide = slides[index];
  const navButton =
    "inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/40 text-zinc-100 transition-colors hover:bg-white/15 disabled:pointer-events-none disabled:opacity-30";

  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="diavetítő"
      aria-label={`${title} – diasor`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={`outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent,#9b59b6)]/70 ${
        fullscreen ? "flex h-full flex-col justify-center gap-3 bg-black p-3 sm:p-6" : "rounded-2xl"
      }`}
    >
      <div
        className={`relative mx-auto w-full touch-pan-y select-none overflow-hidden rounded-xl border border-white/10 bg-black/60 ${fullscreen ? "max-w-[calc((100vh-8rem)*16/9)]" : ""}`}
        style={{ aspectRatio: `${width} / ${height}` }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipeX.current = null)}
      >
        <Image
          key={slide.src}
          src={slide.src}
          alt={`${index + 1}. dia: ${slide.alt}`}
          width={width}
          height={height}
          unoptimized
          priority={index === 0}
          draggable={false}
          className="h-full w-full object-contain"
        />
      </div>

      <div className={`mt-3 flex items-center gap-3 ${fullscreen ? "mx-auto w-full max-w-[calc((100vh-8rem)*16/9)]" : ""}`}>
        <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Előző dia" className={navButton}>
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="flex min-w-0 flex-1 items-baseline gap-2 text-sm text-zinc-300" aria-live="polite">
          <span className="shrink-0 font-mono text-zinc-500">
            {index + 1} / {slides.length}
          </span>
          <span className="truncate" title={slide.alt}>
            {slide.alt}
          </span>
        </p>
        <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Kilépés a teljes képernyőből" : "Teljes képernyő"} className={navButton}>
          {fullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => go(index + 1)} disabled={index === last} aria-label="Következő dia" className={navButton}>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {!fullscreen && (
        <ol ref={stripRef} aria-label="Diák" className="mt-3 flex gap-2 overflow-x-auto pb-2">
          {slides.map((s, i) => (
            <li key={s.src} className="shrink-0">
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`${i + 1}. dia: ${s.alt}`}
                aria-current={i === index ? "true" : undefined}
                className={`block overflow-hidden rounded-md border-2 transition-opacity ${
                  i === index ? "border-[var(--accent,#9b59b6)] opacity-100" : "border-transparent opacity-55 hover:opacity-90"
                }`}
              >
                <Image src={s.src} alt="" width={128} height={Math.round((128 * height) / width)} sizes="128px" className="block h-auto w-32" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
