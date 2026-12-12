/*
 * Shared (server + client) types of the /gamf study pages. The material files themselves are read
 * by materials.ts (server only); the desk components only ever see these plain objects.
 */

/**
 * An illustration on a book page. Diagrams (the default) are drawn in dark ink on a transparent
 * background and get colour-inverted on the night paper; photos (photo: true) are shown as is.
 */
export interface Figure {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
  photo?: boolean;
  credit?: string;
}

export interface QuizOption {
  text: string;
  correct: boolean;
}

/**
 * One idea an essay answer must contain. label: what the reader sees ("szakosodás, specializáció").
 * synonyms: the ways to say it, as word stems (matching rules in desk/essay.ts). weight: its share of
 * the score (default 1).
 */
export interface EssayConcept {
  label: string;
  weight: number;
  synonyms: string[];
}

export type MaterialItem =
  | { type: "concept"; title: string; body: string; figure?: Figure }
  | { type: "code"; title: string; body: string; language?: string; code: string; notes?: string[]; figure?: Figure }
  | { type: "task"; title: string; body: string; solution: string; code?: string; language?: string; figure?: Figure }
  | { type: "quiz"; question: string; options: QuizOption[]; explanation: string }
  /** An essay question: the reader writes the answer, and it is scored by the concepts it contains. */
  | { type: "open"; question: string; answer: string; concepts: EssayConcept[]; explanation?: string };

/** One slide of an assignment deck: an image under public/gamf/<folder>/; alt = the slide's headline. */
export interface Slide {
  src: string;
  alt: string;
}

/** A submitted assignment, shown as its slide deck (every slide of a deck has the same size). */
export interface Assignment {
  title: string;
  /** Small line above the title; defaults to "Beadandó". */
  kicker?: string;
  body: string;
  tags: string[];
  links: { label: string; href: string }[];
  width: number;
  height: number;
  slides: Slide[];
}

export interface Material {
  slug: string;
  title: string;
  subjectIds: string[];
  intro: string;
  sources: { label: string; href: string }[];
  sections: { title: string; items: MaterialItem[] }[];
  /** Assignment decks of the subject (rendered by Assignments.tsx); empty for most subjects. */
  assignments?: Assignment[];
}

/* ---------- desk: book + laptop ---------- */

/** One highlighted run of code: [css class ("" = plain), text]. */
export type Tok = [string, string];

export interface Question {
  id: string;
  source: string;
  text: string;
  options: { key: string; text: string; correct: boolean }[];
  explanation: string;
  type: "single" | "multi" | "text";
  /** The explanation names answers by letter ("a b)"), so the letters must follow a shuffle. */
  letterRefs?: boolean;
  /**
   * An essay question (type "text"): the reader types the answer, and it is scored in percent by
   * these concepts instead of self-grading. options[0] holds the model answer.
   */
  concepts?: EssayConcept[];
}

/** Same text and same options = the same question, even when it appears in several tests. */
export const questionKey = (q: Pick<Question, "text" | "options">): string =>
  (q.text + "|" + q.options.map((o) => o.text).sort().join("|")).toLowerCase().replace(/\s+/g, " ");

export interface Test {
  id: string;
  title: string;
  subtitle: string;
  questions: Question[];
  /** Draw this many random questions on every start (the "full test"). */
  random?: number;
  /** Shown as the featured button on the laptop's start screen. */
  featured?: boolean;
}

/** The smallest unit the book paginates; a page holds a run of blocks. */
export type Block =
  | { k: "chapter"; n: number; title: string; subtitle?: string }
  | { k: "head"; kind: string; title: string }
  | { k: "p"; text: string }
  | { k: "li"; text: string; last: boolean; arrow?: boolean }
  | { k: "code"; lang: string; lines: Tok[][] }
  | { k: "figure"; figure: Figure; label: string }
  | { k: "solution"; id: number }
  | { k: "qa"; n: number; q: Question }
  | { k: "quiz"; test: string; count: number };

export interface Chapter {
  title: string;
  blocks: Block[];
  /** Test on the laptop that belongs to this chapter. */
  test?: string;
}

export interface Solution {
  title: string;
  text: string;
  code?: { lang: string; lines: Tok[][] };
}

export interface BookData {
  slug: string;
  title: string;
  kicker: string;
  intro: string;
  sources: { label: string; href: string }[];
  stats: string[];
  chapters: Chapter[];
  solutions: Solution[];
}
