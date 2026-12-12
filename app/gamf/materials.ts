import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Assignment, EssayConcept, Figure, Material, MaterialItem, Slide } from "./types";

/*
 * Study material pages (/gamf/<slug>): one JSON file per subject in app/data/gamf/<slug>.json.
 * Read at build time (the pages are statically generated), so dropping in a new file adds a page
 * and an "Anyag" button on the matching subject cards of the curriculum.
 */

export type { Figure, Material, MaterialItem, QuizOption } from "./types";

const DIR = path.join(process.cwd(), "app", "data", "gamf");
const SLUG = /^[a-z0-9-]+$/;

export function listMaterialSlugs(): string[] {
  try {
    return fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5))
      .filter((s) => SLUG.test(s))
      .sort();
  } catch {
    return [];
  }
}

function isItem(item: unknown): item is MaterialItem {
  if (!item || typeof item !== "object") return false;
  const i = item as Record<string, unknown>;
  switch (i.type) {
    case "concept":
      return typeof i.title === "string" && typeof i.body === "string";
    case "code":
      return typeof i.title === "string" && typeof i.body === "string" && typeof i.code === "string";
    case "task":
      return typeof i.title === "string" && typeof i.body === "string" && typeof i.solution === "string";
    case "quiz":
      return typeof i.question === "string" && Array.isArray(i.options) && i.options.length > 1 && typeof i.explanation === "string";
    case "open":
      return typeof i.question === "string" && typeof i.answer === "string" && cleanConcepts(i.concepts).length > 0;
    default:
      return false;
  }
}

/** Essay concepts: a label and at least one synonym; weight 1–3 (default 1). Malformed ones are dropped. */
function cleanConcepts(value: unknown): EssayConcept[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((c): EssayConcept[] => {
    if (!c || typeof c !== "object" || typeof c.label !== "string" || !Array.isArray(c.synonyms)) return [];
    const synonyms = c.synonyms.filter((s: unknown): s is string => typeof s === "string" && s.trim() !== "");
    if (!synonyms.length) return [];
    const weight = typeof c.weight === "number" && c.weight > 0 ? Math.min(3, c.weight) : 1;
    return [{ label: c.label, weight, synonyms }];
  });
}

// Only our own files under public/gamf/<folder>/ can be referenced.
const FIGURE_SRC = /^\/gamf\/[a-z0-9-]+\/[a-z0-9._-]+\.(svg|png|jpe?g|webp)$/;

function cleanFigure(value: unknown): Figure | undefined {
  if (!value || typeof value !== "object") return undefined;
  const f = value as Record<string, unknown>;
  if (typeof f.src !== "string" || !FIGURE_SRC.test(f.src) || typeof f.alt !== "string") return undefined;
  if (typeof f.width !== "number" || typeof f.height !== "number" || f.width <= 0 || f.height <= 0) return undefined;
  return {
    src: f.src,
    alt: f.alt,
    width: f.width,
    height: f.height,
    caption: typeof f.caption === "string" ? f.caption : undefined,
    photo: f.photo === true,
    credit: typeof f.credit === "string" ? f.credit : undefined,
  };
}

function cleanItem(item: MaterialItem): MaterialItem {
  if (item.type === "open") {
    const { question, answer, explanation } = item;
    return { type: "open", question, answer, concepts: cleanConcepts(item.concepts), explanation: typeof explanation === "string" ? explanation : undefined };
  }
  if (item.type === "quiz" || !("figure" in item)) return item;
  const figure = cleanFigure(item.figure);
  return figure ? { ...item, figure } : { ...item, figure: undefined };
}

const str = (v: unknown): v is string => typeof v === "string";
const httpsLinks = (v: unknown): { label: string; href: string }[] =>
  Array.isArray(v) ? v.filter((l) => l && str(l.label) && str(l.href) && /^https:\/\//.test(l.href)) : [];

/**
 * Assignment decks of a subject live apart from its study material, in app/data/gamf/beadandok/<slug>.json
 * (an array), so the book's file and the decks can be edited independently. listMaterialSlugs only
 * takes top-level files, so this folder never becomes a page of its own.
 */
function readAssignments(slug: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, "beadandok", `${slug}.json`), "utf8"));
  } catch {
    return [];
  }
}

/** Assignment decks; an assignment without a single valid slide is dropped. */
function cleanAssignments(value: unknown): Assignment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((a): Assignment[] => {
    if (!a || typeof a !== "object" || !str(a.title)) return [];
    const width = typeof a.width === "number" && a.width > 0 ? a.width : 1600;
    const height = typeof a.height === "number" && a.height > 0 ? a.height : 900;
    const slides: Slide[] = Array.isArray(a.slides)
      ? a.slides.filter((s: unknown): s is Slide => !!s && str((s as Slide).src) && FIGURE_SRC.test((s as Slide).src) && str((s as Slide).alt))
      : [];
    if (!slides.length) return [];
    return [
      {
        title: a.title,
        kicker: str(a.kicker) ? a.kicker : undefined,
        body: str(a.body) ? a.body : "",
        tags: Array.isArray(a.tags) ? a.tags.filter(str) : [],
        links: httpsLinks(a.links),
        width,
        height,
        slides: slides.map(({ src, alt }) => ({ src, alt })),
      },
    ];
  });
}

/** Loads and sanitizes one material file; malformed items are dropped instead of breaking the page. */
export function loadMaterial(slug: string): Material | null {
  if (!SLUG.test(slug)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DIR, `${slug}.json`), "utf8")) as Partial<Material>;
    return {
      slug,
      title: typeof raw.title === "string" ? raw.title : slug,
      subjectIds: Array.isArray(raw.subjectIds) ? raw.subjectIds.filter((s): s is string => typeof s === "string") : [],
      intro: typeof raw.intro === "string" ? raw.intro : "",
      sources: Array.isArray(raw.sources)
        ? raw.sources.filter((s) => s && typeof s.label === "string" && typeof s.href === "string" && /^https:\/\//.test(s.href))
        : [],
      sections: Array.isArray(raw.sections)
        ? raw.sections
            .filter((s) => s && typeof s.title === "string" && Array.isArray(s.items))
            // The page numbers the sections itself, so a leading "3. " in the title would be doubled.
            .map((s) => ({ title: s.title.replace(/^\s*\d{1,2}\.\s+/, ""), items: s.items.filter(isItem).map(cleanItem) }))
            .filter((s) => s.items.length > 0)
        : [],
      assignments: cleanAssignments(readAssignments(slug)),
    };
  } catch {
    return null;
  }
}

/**
 * subject id -> material pages that cover it (for the curriculum buttons). A page with only
 * assignment decks and no chapters is labelled "Beadandó" instead of "Anyag".
 */
export function materialsBySubject(): Record<string, { slug: string; title: string; label: string }[]> {
  const map: Record<string, { slug: string; title: string; label: string }[]> = {};
  for (const slug of listMaterialSlugs()) {
    const m = loadMaterial(slug);
    if (!m) continue;
    const label = m.sections.length === 0 && m.assignments?.length ? "Beadandó" : "Anyag";
    for (const id of m.subjectIds) (map[id] ??= []).push({ slug, title: m.title, label });
  }
  return map;
}
