import { questionKey, type Block, type BookData, type Chapter, type Material, type Question, type Solution, type Test } from "../types";
import { highlight } from "./highlight";

/*
 * Turns a material file (or the OS question bank) into what the desk shows: the book's chapters as
 * flat block lists, the task solutions (opened as sticky notes), and the tests for the laptop.
 */

/** The material text format as blocks: blank line = paragraph, "- " lines = bullets. */
export function richBlocks(text: string): Block[] {
  const out: Block[] = [];
  for (const paragraph of text.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/)) {
    let plain: string[] = [];
    const flush = () => {
      if (plain.length) out.push({ k: "p", text: plain.join("\n") });
      plain = [];
    };
    for (const line of paragraph.split("\n")) {
      const bullet = line.match(/^\s*[-•]\s+(.*)$/);
      if (bullet) {
        flush();
        out.push({ k: "li", text: bullet[1], last: false });
      } else plain.push(line);
    }
    flush();
  }
  // A list's last bullet keeps the paragraph gap below it.
  out.forEach((b, i) => {
    if (b.k === "li") b.last = out[i + 1]?.k !== "li";
  });
  return out.filter((b) => b.k !== "p" || b.text.trim());
}

const KIND = { concept: "Elmélet", code: "Kód", task: "Feladat" } as const;
const KEYS = "ABCDEFGH";

export function buildMaterial(material: Material): { book: BookData; tests: Test[] } {
  const solutions: Solution[] = [];
  const tests: Test[] = [];
  const allQuestions: Question[] = [];
  let figures = 0;
  let essayCount = 0;

  const chapters: Chapter[] = material.sections.map((section, ci) => {
    const blocks: Block[] = [];
    const questions: Question[] = [];
    let chapterFigures = 0;

    section.items.forEach((item, ii) => {
      if (item.type === "open") {
        // The model answer sits in options[0], where the self-graded text questions keep theirs.
        questions.push({
          id: `${ci}-${ii}`,
          source: section.title,
          text: item.question,
          options: [{ key: "A", text: item.answer, correct: true }],
          explanation: item.explanation ?? "",
          type: "text",
          concepts: item.concepts,
        });
        return;
      }
      if (item.type === "quiz") {
        const correct = item.options.filter((o) => o.correct).length;
        questions.push({
          id: `${ci}-${ii}`,
          source: section.title,
          text: item.question,
          options: item.options.map((o, oi) => ({ key: KEYS[oi] ?? String(oi + 1), text: o.text, correct: o.correct })),
          explanation: item.explanation,
          type: correct > 1 ? "multi" : "single",
        });
        return;
      }
      blocks.push({ k: "head", kind: KIND[item.type], title: item.title });
      blocks.push(...richBlocks(item.body));
      if (item.figure) {
        figures++;
        blocks.push({ k: "figure", figure: item.figure, label: `${ci + 1}.${++chapterFigures}. ábra` });
      }
      if (item.type === "code") {
        blocks.push({ k: "code", lang: item.language ?? "", lines: highlight(item.code, item.language) });
        for (const note of item.notes ?? []) blocks.push({ k: "li", text: note, last: false, arrow: true });
        const last = blocks[blocks.length - 1];
        if (last.k === "li") last.last = true;
      }
      if (item.type === "task") {
        solutions.push({
          title: item.title,
          text: item.solution,
          code: item.code ? { lang: item.language ?? "", lines: highlight(item.code, item.language) } : undefined,
        });
        blocks.push({ k: "solution", id: solutions.length - 1 });
      }
    });

    let test: string | undefined;
    const essays = questions.filter((q) => q.concepts);
    if (questions.length && blocks.length === 0) {
      // A chapter of questions only: list them (without answers) so the page isn't empty.
      blocks.push({ k: "p", text: "A fejezet kérdései. Gondold végig mindet, aztán a laptopon ellenőrizd a válaszaidat:" });
      questions.forEach((q, qi) => blocks.push({ k: "li", text: `${qi + 1}. ${q.text}`, last: qi === questions.length - 1 }));
    } else if (essays.length) {
      // Essay questions are listed after the chapter's text too: they are what to prepare for.
      blocks.push({ k: "p", text: "A kérdések (a válaszokat a laptopon írod meg):" });
      essays.forEach((q, qi) => blocks.push({ k: "li", text: `${qi + 1}. ${q.text}`, last: qi === essays.length - 1 }));
    }
    if (questions.length) {
      test = `c${ci}`;
      tests.push({ id: test, title: section.title, subtitle: essays.length ? `${ci + 1}. fejezet · kifejtős, %-os értékelés` : `${ci + 1}. fejezet`, questions });
      // Essays stay in their own test: the mixed test is a quick multiple-choice round.
      allQuestions.push(...questions.filter((q) => !q.concepts));
      essayCount += essays.length;
      blocks.push({ k: "quiz", test, count: questions.length });
    }
    return { title: section.title, blocks, test };
  });

  if (tests.length > 1 && allQuestions.length) {
    tests.unshift({
      id: "mind",
      title: "Vegyes teszt",
      subtitle: `mind a ${allQuestions.length} kérdés, keverve`,
      questions: allQuestions,
      random: allQuestions.length,
      featured: true,
    });
  } else if (tests.length) tests[0].featured = true;

  const items = material.sections.reduce((n, s) => n + s.items.filter((i) => i.type !== "quiz" && i.type !== "open").length, 0);
  return {
    book: {
      slug: material.slug,
      title: material.title,
      kicker: "NJE GAMF · Mérnökinformatikus BSc",
      intro: material.intro,
      sources: material.sources,
      stats: [
        `${chapters.length} fejezet`,
        `${items} lecke és feladat`,
        figures ? `${figures} ábra` : "",
        allQuestions.length ? `${allQuestions.length} kvízkérdés a laptopon` : "",
        essayCount ? `${essayCount} kifejtős kérdés %-os értékeléssel` : "",
      ].filter(Boolean),
      chapters,
      solutions,
    },
    tests,
  };
}

/* ---------- Operációs rendszerek question bank ---------- */

interface BankSection {
  title: string;
  subtitle: string;
  questions: Omit<Question, "id" | "source">[];
}

export const FULL_TEST_SIZE = 50;

const ORDINAL: Record<string, number> = { első: 1, második: 2, harmadik: 3, negyedik: 4, ötödik: 5 };

// Option keys are uppercased: the keyboard handler and the laptop keys use A–H (the bank stores a–g).
const withIds = (section: BankSection, index: number, label: string): Question[] =>
  section.questions.map((q, i) => ({
    ...q,
    options: q.options.map((o) => ({ ...o, key: o.key.toUpperCase() })),
    id: `${index}-${i}`,
    source: label,
    letterRefs: true,
  }));

/** Lecture N + practice N become one "N. gyak/elmélet" test; the summaries, the ZH and the exams stay separate. */
export function buildBank(sections: BankSection[]): { book: BookData; tests: Test[] } {
  const byNumber = new Map<number, { lecture?: [BankSection, number]; practice?: [BankSection, number] }>();
  const summaries: [BankSection, number][] = [];
  const exams: [BankSection, number][] = [];
  const zhs: [BankSection, number][] = [];

  sections.forEach((section, index) => {
    const m = section.title.match(/^(\d+)\. (előadás|gyakorlat)/);
    if (m) {
      const entry = byNumber.get(+m[1]) ?? {};
      if (m[2] === "előadás") entry.lecture = [section, index];
      else entry.practice = [section, index];
      byNumber.set(+m[1], entry);
    } else if (/vizsga/i.test(section.title)) exams.push([section, index]);
    else if (/ZH/.test(section.title)) zhs.push([section, index]);
    else summaries.push([section, index]);
  });

  const tests: Test[] = [...byNumber.entries()]
    .sort(([a], [b]) => a - b)
    .map(([n, { lecture, practice }]) => ({
      id: String(n),
      title: lecture && practice ? `${n}. gyak/elmélet` : lecture ? `${n}. elmélet` : `${n}. gyakorlat`,
      subtitle: [lecture?.[0].subtitle, practice?.[0].subtitle].filter(Boolean).join(" · "),
      questions: [
        ...(lecture ? withIds(lecture[0], lecture[1], `${n}. elmélet`) : []),
        ...(practice ? withIds(practice[0], practice[1], `${n}. gyakorlat`) : []),
      ],
    }));

  if (summaries.length) {
    tests.push({
      id: "osszefoglalo",
      title: "Összefoglaló",
      subtitle: summaries.map(([s]) => s.subtitle).join(" · "),
      questions: summaries.flatMap(([s, i]) => withIds(s, i, s.title)),
    });
  }
  for (const [s, i] of zhs) {
    const n = s.title.match(/(\d+)\./)?.[1] ?? ORDINAL[s.title.split(" ")[0].toLowerCase()];
    tests.push({ id: `zh-${i}`, title: n ? `${n}. kis ZH` : "Kis ZH", subtitle: s.subtitle, questions: withIds(s, i, s.title) });
  }
  for (const [s, i] of exams) {
    const date = s.title.match(/\d{4}\.\d{2}\.\d{2}/)?.[0];
    tests.push({ id: `vizsga-${i}`, title: date ? `Vizsga – ${date}` : "Vizsga", subtitle: s.subtitle, questions: withIds(s, i, s.title) });
  }

  // For the random full test, questions repeated across tests (same text and options) count once.
  const seen = new Set<string>();
  const unique = sections
    .flatMap((s, i) => withIds(s, i, s.title))
    .filter((q) => {
      const key = questionKey(q);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const chapters: Chapter[] = tests.map((test) => ({
    title: test.title,
    test: test.id,
    blocks: [
      ...test.questions.map((q, i): Block => ({ k: "qa", n: i + 1, q })),
      { k: "quiz", test: test.id, count: test.questions.length },
    ],
  }));

  tests.unshift({
    id: "teljes",
    title: "Teljes teszt",
    subtitle: `${FULL_TEST_SIZE} véletlen kérdés a ${unique.length} különbözőből, minden indításkor más`,
    questions: unique,
    random: FULL_TEST_SIZE,
    featured: true,
  });

  return {
    book: {
      slug: "opszisz",
      title: "Operációs rendszerek",
      kicker: "ZH-gyakorló · kérdésbank megoldókulccsal",
      intro:
        "A könyvben minden kérdés ott van a helyes válasszal és a magyarázattal, tesztenként. Olvasd át, aztán a laptopon tedd próbára magad: ott a válaszok rejtve vannak, és a végén látod, mit kell még átnézni.",
      sources: [],
      stats: [`${tests.length - 1} teszt`, `${unique.length} különböző kérdés`, `Teljes teszt: ${FULL_TEST_SIZE} véletlen kérdés`],
      chapters,
      solutions: [],
    },
    tests,
  };
}
