// Study helpers attached to subjects of the curriculum (subject id -> buttons on its card).
// The same id exists in both curricula when the subject didn't change. Add an entry when a helper is ready.
export interface SubjectHelper {
  href: string;
  label: string;
  /** Opens in a new tab (e.g. a GitHub repository). */
  external?: boolean;
}

const github = (repo: string, label = "GitHub"): SubjectHelper => ({
  href: `https://github.com/CsikSzabi04/${repo}`,
  label,
  external: true,
});

const OPSZISZ: SubjectHelper = { href: "/gamf/opszisz", label: "ZH" };

export const SUBJECT_HELPERS: Record<string, SubjectHelper[]> = {
  // 2. félév
  // villamossagtan: its "Anyag" page comes from app/data/gamf/villanytan.json
  "programozas-ii": [github("C-sharp", "GitHub (C#)")],
  "szamitogep-architekturak-i": [github("SZAR")],
  "algoritmusok-es-adatstrukturak": [github("algoritmusok-adatstrukturak"), github("C-", "GitHub (C++ alapok)")],
  // 3. félév
  "operacios-rendszerek": [OPSZISZ],
  "szamitogep-architekturak-es-operacios-re": [OPSZISZ, github("SZAR", "GitHub (SZAR)")], // 2026: merged subject
  adatbazisok: [github("adatbazisok")],
  "programozasi-paradigmak-es-technikak-pr": [github("Prog_Paradigma")],
};
