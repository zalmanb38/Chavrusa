// Navigation rules for the Library subject pages, one system for every subject (and for thousands of Sefarim).
// Pure and import-free so the tests can load it.
//
//  - A subject whose Sefarim fall into two or more collections (Sedarim, Rebbeim, Codes, Chumash/Nevi'im/Kesuvim) gets a row of
//    collection chips, Hebrew first, in catalogue (chronological / canonical) order. Choosing one filters the page to that
//    collection, so the Sefarim are one tap away however long the subject grows; "All" returns to the full list.
//  - A collection of nine or more Sefarim, and every Seder, uses compact cards; smaller collections keep the arch cards.

export type TalmudKind = "bavli" | "yerushalmi" | "ketanos";
export const KETANOS_COLLECTION = "Masechtos Ketanos";
/** Bavli is the default and has no query parameter. */
export const talmudParam = (k: TalmudKind | null): string => (k === "yerushalmi" || k === "ketanos" ? k : "");
/** Never select an unavailable kind, including from a stale or malformed URL. */
export function selectTalmudKind(kinds: readonly TalmudKind[], requested: string | undefined): TalmudKind | null {
  if (kinds.length < 2) return null;
  return kinds.find((k) => k === requested) ?? kinds[0];
}

/** Which Talmud a Gemara work belongs to, from its catalogued title. Everything catalogued today is Bavli. */
export function talmudKindOf(work: { title: string; hebrewTitle?: string | null; collection?: string | null }): TalmudKind {
  if (work.collection === KETANOS_COLLECTION) return "ketanos";
  return /yerushalmi/i.test(work.title) || /ירושלמי/.test(work.hebrewTitle ?? "") ? "yerushalmi" : "bavli";
}

/** The Talmuds present in a list of Gemara works, Bavli first. Two or more means a Bavli / Yerushalmi switch is offered. */
export function talmudKindsIn(works: readonly { title: string; hebrewTitle?: string | null; collection?: string | null }[]): TalmudKind[] {
  const have = new Set(works.map(talmudKindOf));
  return (["bavli", "yerushalmi", "ketanos"] as const).filter((k) => have.has(k));
}

/** A bilingual label "עברית — Latin" split into its parts; a Hebrew-only label has no Latin part. */
export function splitLabel(label: string): { hebrew: string; latin: string | null } {
  const i = label.indexOf(" — ");
  return i === -1 ? { hebrew: label, latin: null } : { hebrew: label.slice(0, i), latin: label.slice(i + 3) };
}

/** Subjects whose collections are Sedarim: always compact. */
export const SEDER_SUBJECTS: readonly string[] = ["Mishnah", "Gemara", "Tosefta"];
export const COMPACT_AT = 9;

export function compactGroup(subject: string, count: number): boolean {
  return SEDER_SUBJECTS.includes(subject) || count >= COMPACT_AT;
}

/** Subjects whose collection navigation is shown prominently (boxed, larger): the seven Rebbeim. */
/** Works listed first within their collection on a subject page (ordering only, no new wording): the Kitzur Shulchan Aruch, the code a beginner can learn straight through. */
export const LEAD_WORK_IDS: readonly string[] = ["W0179"];
export function leadFirst<T extends { id: string; order: number }>(works: readonly T[]): T[] {
  const rank = (w: T) => (LEAD_WORK_IDS.includes(w.id) ? 0 : 1);
  return [...works].sort((a, b) => rank(a) - rank(b) || a.order - b.order);
}

export const PROMINENT_NAV_SUBJECTS: readonly string[] = ["Chabad Chassidus"];

// ── Same-page section navigation ─────────────────────────────────────────────────────────────────────────────────────────
// On a subject page every collection is its own section with a stable, shareable anchor (/library/subject/tanach#neviim).
// The collection chips are plain in-page links to those anchors, so choosing one scrolls (smoothly, unless the visitor prefers
// reduced motion) without reloading or hiding the other collections. An anchor is only ever offered for a section that is
// rendered: every collection with at least one Sefer always renders its section, capped so a very large subject stays light, and
// a capped section links to its own scoped, paged view (?c=) for the rest.

/** Sefarim shown per collection section before "show more". */
export const SECTION_PAGE = 60;
/** Above this many collections in one subject, each section shows fewer Sefarim so the page stays light. */
export const MANY_COLLECTIONS = 12;
export const SECTION_PAGE_WHEN_MANY = 12;

export function sectionCap(collectionCount: number): number {
  return collectionCount > MANY_COLLECTIONS ? SECTION_PAGE_WHEN_MANY : SECTION_PAGE;
}

/** ids already used on the subject page, so an anchor can never shadow them. */
export const RESERVED_IDS: readonly string[] = ["subject-q", "main", "content", "top"];

export type SectionPlan = { collection: string; anchor: string; total: number; shown: number; truncated: boolean };

/**
 * One section per collection, in the order given, each with a unique anchor derived from the collection's slug.
 * `slugOf` is the site's subject-slug function. Anchors are made unique and never collide with ids the page itself uses.
 */
export function planSections(groups: readonly { collection: string; count: number }[], slugOf: (c: string) => string, reserved: readonly string[] = RESERVED_IDS): SectionPlan[] {
  const kept = groups.filter((g) => g.count > 0);
  const cap = sectionCap(kept.length);
  const used = new Set(reserved);
  return kept.map((g) => {
    const base = slugOf(g.collection) || "section";
    let anchor = base;
    for (let n = 2; used.has(anchor); n++) anchor = `${base}-${n}`;
    used.add(anchor);
    const shown = Math.min(g.count, cap);
    return { collection: g.collection, anchor, total: g.count, shown, truncated: g.count > shown };
  });
}
