// Navigation rules for the Library subject pages, one system for every subject (and for thousands of Sefarim).
// Pure and import-free so the tests can load it.
//
//  - A subject whose Sefarim fall into two or more collections (Sedarim, Rebbeim, Codes, Chumash/Nevi'im/Kesuvim) gets a row of
//    collection chips, Hebrew first, in catalogue (chronological / canonical) order. Choosing one filters the page to that
//    collection, so the Sefarim are one tap away however long the subject grows; "All" returns to the full list.
//  - A collection of nine or more Sefarim, and every Seder, uses compact cards; smaller collections keep the arch cards.

export type TalmudKind = "bavli" | "yerushalmi";

/** Which Talmud a Gemara work belongs to, from its catalogued title. Everything catalogued today is Bavli. */
export function talmudKindOf(work: { title: string; hebrewTitle?: string | null }): TalmudKind {
  return /yerushalmi/i.test(work.title) || /ירושלמי/.test(work.hebrewTitle ?? "") ? "yerushalmi" : "bavli";
}

/** The Talmuds present in a list of Gemara works, Bavli first. Two or more means a Bavli / Yerushalmi switch is offered. */
export function talmudKindsIn(works: readonly { title: string; hebrewTitle?: string | null }[]): TalmudKind[] {
  const have = new Set(works.map(talmudKindOf));
  return (["bavli", "yerushalmi"] as const).filter((k) => have.has(k));
}

/** A bilingual label "עברית — Latin" split into its parts; a Hebrew-only label has no Latin part. */
export function splitLabel(label: string): { hebrew: string; latin: string | null } {
  const i = label.indexOf(" — ");
  return i === -1 ? { hebrew: label, latin: null } : { hebrew: label.slice(0, i), latin: label.slice(i + 3) };
}

/** Subjects whose collections are Sedarim: always compact. */
export const SEDER_SUBJECTS: readonly string[] = ["Mishnah", "Gemara"];
export const COMPACT_AT = 9;

export function compactGroup(subject: string, count: number): boolean {
  return SEDER_SUBJECTS.includes(subject) || count >= COMPACT_AT;
}

/** Subjects whose collection navigation is shown prominently (boxed, larger): the seven Rebbeim. */
export const PROMINENT_NAV_SUBJECTS: readonly string[] = ["Chabad Chassidus"];
