import type { EssayConcept } from "../types";

/*
 * Scores a typed essay answer by the concepts it contains. Every concept lists the ways to say it
 * (synonyms) as word stems; case and accents don't matter ("ismetlod" = "ismétlőd"):
 *   "szakosod"      a word that starts with it: szakosodott, szakosodás, szakosodnak (suffixes)
 *   "*folyamat"     may also stand inside a compound: munkafolyamat, gyártásfolyamatot
 *   "=cel"          that exact word only
 *   "egy feladat"   several stems: each must appear, within a few words of each other
 * Stems of 3 letters or less match whole words only. Stems of 7+ letters forgive one typo inside
 * them (not in their first or last two letters, so "informal" never matches "információ").
 * A concept counts when any of its synonyms matches; the score is the weight of the concepts found
 * over the total weight, in percent.
 */

export interface Token {
  word: string;
  start: number;
  end: number;
}

interface Stem {
  s: string;
  mode: "prefix" | "inside" | "exact";
}

export interface EssayResult {
  percent: number;
  /** found[i]: concept i is in the answer. */
  found: boolean[];
  tokens: Token[];
  /** Indexes of the tokens that matched a concept (for highlighting the answer). */
  hits: Set<number>;
}

/** Lower case, no accents: ő → o, ű → u, á → a. */
export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function tokenize(text: string): Token[] {
  return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => {
    const start = m.index ?? 0;
    return { word: fold(m[0]), start, end: start + m[0].length };
  });
}

function parseStem(raw: string): Stem {
  let s = fold(raw.trim());
  let mode: Stem["mode"] = "prefix";
  if (s.startsWith("*")) {
    mode = "inside";
    s = s.slice(1);
  } else if (s.startsWith("=")) {
    mode = "exact";
    s = s.slice(1);
  }
  if (mode === "prefix" && s.length <= 3) mode = "exact";
  return { s, mode };
}

/** a and b differ by at most one inserted, deleted or replaced letter. */
function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

function matches({ s, mode }: Stem, word: string): boolean {
  if (!s) return false;
  if (mode === "exact") return word === s;
  if (word.startsWith(s) || (mode === "inside" && word.includes(s))) return true;
  if (s.length < 7) return false;
  // One typo, kept away from the stem's edges: the start and the ending must be right.
  for (const n of [s.length - 1, s.length, s.length + 1]) {
    const p = word.slice(0, n);
    if (p.length === n && p.slice(0, 2) === s.slice(0, 2) && p.slice(-2) === s.slice(-2) && oneEdit(s, p)) return true;
  }
  return false;
}

const NEAR = 4;

/** The tokens one synonym matches (all its stems close together), or null. */
function findSynonym(synonym: string, tokens: Token[]): number[] | null {
  const stems = synonym.split(/\s+/).filter(Boolean).map(parseStem);
  if (!stems.length) return null;
  const positions = stems.map((stem) => tokens.flatMap((t, i) => (matches(stem, t.word) ? [i] : [])));
  if (positions.some((p) => p.length === 0)) return null;
  for (const anchor of positions[0]) {
    const picked = [anchor];
    for (const list of positions.slice(1)) {
      const near = list.filter((i) => Math.abs(i - anchor) <= NEAR && !picked.includes(i));
      if (!near.length) break;
      picked.push(near.reduce((a, b) => (Math.abs(a - anchor) <= Math.abs(b - anchor) ? a : b)));
    }
    if (picked.length === stems.length) return picked;
  }
  return null;
}

export function scoreEssay(concepts: EssayConcept[], answer: string): EssayResult {
  const tokens = tokenize(answer);
  const hits = new Set<number>();
  const found = concepts.map((c) => {
    let any = false;
    for (const synonym of c.synonyms) {
      const at = findSynonym(synonym, tokens);
      if (at) {
        any = true;
        at.forEach((i) => hits.add(i));
      }
    }
    return any;
  });
  const total = concepts.reduce((n, c) => n + c.weight, 0);
  const got = concepts.reduce((n, c, i) => n + (found[i] ? c.weight : 0), 0);
  return { percent: total ? Math.round((got / total) * 100) : 0, found, tokens, hits };
}

/** The answer cut into plain and matched runs, for highlighting. */
export function answerRuns(answer: string, { tokens, hits }: Pick<EssayResult, "tokens" | "hits">): { text: string; hit: boolean }[] {
  const runs: { text: string; hit: boolean }[] = [];
  let at = 0;
  tokens.forEach((t, i) => {
    if (!hits.has(i)) return;
    if (t.start > at) runs.push({ text: answer.slice(at, t.start), hit: false });
    runs.push({ text: answer.slice(t.start, t.end), hit: true });
    at = t.end;
  });
  if (at < answer.length) runs.push({ text: answer.slice(at), hit: false });
  return runs;
}
