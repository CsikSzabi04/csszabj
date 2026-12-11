import { Fragment, type ReactNode } from "react";
import Image from "next/image";
import { Laptop } from "lucide-react";
import type { Block, Tok } from "../types";
import { LANGUAGE_LABEL } from "./highlight";

/* How one block of the book looks on paper (the same markup is used for measuring the pages). */

/** `backticks` → inline code; everything else is plain text (no HTML from the data files). */
export function Ink({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
          <code key={i}>{part.slice(1, -1)}</code>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** Rich text for notes outside the paginated flow (solutions, explanations). */
export function InkParagraphs({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  text
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .forEach((paragraph, pi) => {
      const bullets: string[] = [];
      const plain: string[] = [];
      const flush = (key: string) => {
        if (plain.length) blocks.push(<p key={`p${key}`} className="whitespace-pre-line"><Ink text={plain.splice(0).join("\n")} /></p>);
        if (bullets.length)
          blocks.push(
            <ul key={`u${key}`} className="list-disc space-y-1 pl-5">
              {bullets.splice(0).map((b, bi) => (
                <li key={bi}>
                  <Ink text={b} />
                </li>
              ))}
            </ul>,
          );
      };
      paragraph.split("\n").forEach((line, li) => {
        const m = line.match(/^\s*[-•]\s+(.*)$/);
        if (m) {
          if (plain.length) flush(`${pi}-${li}`);
          bullets.push(m[1]);
        } else {
          if (bullets.length) flush(`${pi}-${li}`);
          plain.push(line);
        }
      });
      flush(`${pi}-end`);
    });
  return <div className="space-y-2.5">{blocks}</div>;
}

export function CodeLines({ lines, from = 0, lang, total, cont }: { lines: Tok[][]; from?: number; lang: string; total: number; cont?: boolean }) {
  const label = LANGUAGE_LABEL[lang] ?? lang;
  return (
    <div className="dk-code">
      <div className="dk-code-head">
        <span>{label || "Lista"}</span>
        <span>{total} sor</span>
      </div>
      {cont && <span className="dk-code-cont">folytatás</span>}
      <div className="dk-code-body">
        <pre className="dk-code-ln" aria-hidden="true">
          {lines.map((_, i) => from + i + 1).join("\n")}
        </pre>
        <pre className="dk-code-src" data-lenis-prevent>
          <code>
            {lines.map((line, i) => (
              <Fragment key={i}>
                {line.map(([cls, text], j) =>
                  cls ? (
                    <span key={j} className={`t-${cls}`}>
                      {text}
                    </span>
                  ) : (
                    <Fragment key={j}>{text}</Fragment>
                  ),
                )}
                {i < lines.length - 1 ? "\n" : ""}
              </Fragment>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}

interface Props {
  block: Block;
  /** Only part of a code listing on this page: [from, to). */
  range?: [number, number];
  onSolution?: (id: number) => void;
  onQuiz?: (test: string) => void;
  /** Measuring copy: no interaction, no image loading priority. */
  ghost?: boolean;
}

export default function BlockView({ block, range, onSolution, onQuiz, ghost }: Props) {
  switch (block.k) {
    case "chapter":
      return (
        <div className="dk-blk dk-blk-chapter">
          <div className="dk-ch-num" aria-hidden="true">
            {String(block.n).padStart(2, "0")}
          </div>
          <h2 className="dk-ch-title">{block.title}</h2>
          {block.subtitle && <p className="mt-1 text-[13px] italic text-[var(--ink-soft)]">{block.subtitle}</p>}
          <div className="dk-ornament" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path d="M7 0 L9 5 L14 7 L9 9 L7 14 L5 9 L0 7 L5 5 Z" fill="currentColor" opacity="0.8" />
            </svg>
          </div>
        </div>
      );
    case "head":
      return (
        <div className="dk-blk dk-blk-head">
          <span className="dk-kind" data-kind={block.kind}>
            {block.kind}
          </span>
          <h3 className="dk-head-title">
            <Ink text={block.title} />
          </h3>
        </div>
      );
    case "p":
      return (
        <div className="dk-blk dk-blk-p">
          <p>
            <Ink text={block.text} />
          </p>
        </div>
      );
    case "li":
      return (
        <div className={`dk-blk dk-blk-li${block.last ? " is-last" : ""}${block.arrow ? " is-arrow" : ""}`}>
          <span>
            <Ink text={block.text} />
          </span>
        </div>
      );
    case "figure": {
      const { figure } = block;
      const raster = !figure.src.endsWith(".svg");
      return (
        <figure className="dk-blk dk-blk-figure">
          <Image
            src={figure.src}
            alt={figure.alt}
            width={figure.width}
            height={figure.height}
            unoptimized={!raster}
            loading={ghost ? "lazy" : undefined}
            className={`dk-fig-img${figure.photo ? "" : " is-ink"}${raster && !figure.photo ? " is-raster" : ""}`}
            style={{ maxWidth: Math.min(figure.width, 520) }}
          />
          <figcaption className="dk-figcap">
            <b>{block.label}</b>
            {figure.caption ?? figure.alt}
            {figure.credit && <span className="not-italic opacity-70"> · {figure.credit}</span>}
          </figcaption>
        </figure>
      );
    }
    case "code": {
      const [from, to] = range ?? [0, block.lines.length];
      return (
        <div className="dk-blk dk-blk-code">
          <CodeLines lines={block.lines.slice(from, to)} from={from} lang={block.lang} total={block.lines.length} cont={from > 0} />
        </div>
      );
    }
    case "solution":
      return (
        <div className="dk-blk dk-blk-solution">
          <button type="button" className="dk-sticky" tabIndex={ghost ? -1 : undefined} onClick={() => onSolution?.(block.id)}>
            <span className="dk-hand text-[22px] leading-none">Megoldás</span>
            <span className="text-[11.5px] leading-snug opacity-75">kattints, és lehúzom a cetlit</span>
          </button>
        </div>
      );
    case "quiz":
      return (
        <div className="dk-blk dk-blk-quiz">
          <button type="button" className="dk-quizlink" tabIndex={ghost ? -1 : undefined} onClick={() => onQuiz?.(block.test)}>
            <Laptop className="h-5 w-5 flex-none text-[var(--mark)]" aria-hidden="true" />
            <span className="flex-1">
              <b>{block.count} kérdés</b> vár a laptopon ehhez a fejezethez.
            </span>
            <span className="font-semibold text-[var(--mark)]">Indítás ↓</span>
          </button>
        </div>
      );
    case "qa": {
      const { q, n } = block;
      return (
        <div className="dk-blk dk-blk-qa">
          <div className="dk-qa-q">
            <span className="dk-qa-n">{n}.</span>
            <span>
              <Ink text={q.text} />
              {q.type === "multi" && <span className="ml-1.5 text-[11px] font-normal italic text-[var(--ink-faint)]">(több jó)</span>}
            </span>
          </div>
          <div className="dk-qa-opts">
            {q.type === "text" ? (
              <div className="dk-qa-opt is-ok">
                <span className="dk-check" aria-hidden="true">✓</span>
                <span>
                  <Ink text={q.options[0]?.text ?? ""} />
                </span>
              </div>
            ) : (
              q.options.map((o) => (
                <div key={o.key} className={`dk-qa-opt${o.correct ? " is-ok" : ""}`}>
                  <span className="dk-qa-key">{o.correct ? <span className="dk-check">✓</span> : `${o.key.toLowerCase()})`}</span>
                  <span>
                    <Ink text={o.text} />
                  </span>
                </div>
              ))
            )}
          </div>
          {q.explanation && (
            <p className="dk-qa-why">
              <Ink text={q.explanation} />
            </p>
          )}
        </div>
      );
    }
  }
}
