// Small view helpers shared by the library pages: URL state and labels.
// Pure and import-free, so the tests can load it.

import { hebrewDafLabel, toHebrewNumeral } from "./reference";
import type { Association, Format, ResourceScope, Work } from "./types";

/** URL segment for a work: stable ID first, readable slug after. */
export function workSlug(work: { id: string; title: string }): string {
  const slug = work.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug ? `${work.id}-${slug}` : work.id;
}

/** Decode a URL segment; null (never an exception) for malformed, oversized or control-character input. */
export function safeDecode(segment: string): string | null {
  if (segment.length > 200) return null;
  try {
    const s = decodeURIComponent(segment);
    return s === "" || /[\u0000-\u001f\u007f/\\]/.test(s) ? null : s;
  } catch {
    return null;
  }
}

/**
 * Resolve a URL segment to a work. A segment is the canonical slug (ID, hyphen, readable slug) or the bare ID; an old or
 * wrong slug after a correct ID still resolves (the page then redirects to the canonical URL). IDs may contain hyphens
 * (S-W1), so the match is by ID prefix at a hyphen boundary, never by splitting at the first hyphen. Anything malformed,
 * unknown or ambiguous (two IDs fit and neither is the exact canonical form) returns null so the page fails closed with 404.
 */
export function findWorkBySegment<W extends { id: string; title: string }>(works: readonly W[], segment: string): W | null {
  const s = safeDecode(segment);
  if (s === null) return null;
  const hits = works.filter((w) => s === w.id || s.startsWith(w.id + "-"));
  if (hits.length === 0) return null;
  const canonical = hits.filter((w) => s === w.id || s === workSlug(w));
  if (canonical.length > 0) return canonical.length === 1 ? canonical[0] : null;
  return hits.length === 1 ? hits[0] : null;
}

export type FormatFilter = "all" | "text" | "audio" | "video";

export function parseFormatFilter(v: string | undefined): FormatFilter {
  return v === "text" || v === "audio" || v === "video" ? v : "all";
}

/**
 * Read / Listen / Watch. A "media" resource is a lesson series that carries both recordings and video, so it is found under
 * Listen and under Watch. Mixed and catalogue entries (a site section, an index) live under All, and under Other where offered.
 */
export function matchesFormat(format: Format, filter: FormatFilter): boolean {
  if (filter === "all") return true;
  if (format === "media") return filter === "audio" || filter === "video";
  return format === filter;
}

export interface LibraryState {
  q?: string;
  cat?: string;
  ref?: string;
  format?: FormatFilter;
  lang?: string[];
  ed?: string;
  sec?: string;
}

/** Query string for the current state, with changes applied; defaults omitted. */
export function stateQuery(state: LibraryState, changes: Partial<LibraryState> = {}): string {
  const s = { ...state, ...changes };
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.cat) p.set("cat", s.cat);
  if (s.ref) p.set("ref", s.ref);
  if (s.format && s.format !== "all") p.set("format", s.format);
  for (const l of s.lang ?? []) p.append("lang", l);
  if (s.ed) p.set("ed", s.ed);
  if (s.sec) p.set("sec", s.sec);
  const out = p.toString();
  return out ? `?${out}` : "";
}

/** The reference as shown: "2a · ב׳ ע״א" (Latin first, Hebrew beside). */
export function dafDisplay(daf: number, amud: "a" | "b") {
  return { latin: `${daf}${amud}`, hebrew: hebrewDafLabel(daf, amud) };
}

/** A reference key as shown in this language: Hebrew daf/amud in Hebrew. */
export function refLabel(key: string, locale: string, scheme: "bavli" | "numeric" | null): string {
  const m = key.match(/^(\d{1,3})([ab])$/);
  if (locale === "he" && scheme === "bavli" && m) return hebrewDafLabel(+m[1], m[2] as "a" | "b");
  return key;
}

/** Hebrew title large, local-language (English) line beneath. */
export function workTitles(work: Work) {
  if (work.hebrewTitle) return { primary: work.hebrewTitle, secondary: work.title };
  return { primary: work.title, secondary: null as string | null };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Own-script names for the verified languages we may meet. */
export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  he: "עברית",
  yi: "ייִדיש",
  arc: "ארמית",
  fr: "Français",
  es: "Español",
};

export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code;
}

/** URL segment for a subject (catalogue category). */
export function subjectSlug(category: string): string {
  return category
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Hero names from the work's own titles. "תלמוד בבלי — ברכות" with
 * "Talmud Bavli: Berachos" becomes the short Hebrew name large, the short
 * English name beneath, and the series name as a kicker, so the work keeps its
 * full identity. Titles without that shape are shown as they are.
 */
export function heroTitles(work: Work): {
  kicker: { he: string; en: string } | null;
  primary: string;
  secondary: string | null;
} {
  const he = work.hebrewTitle;
  if (he) {
    const hp = he.split(/\s[—–]\s/);
    const ep = work.title.split(/:\s+/);
    if (hp.length > 1 && ep.length > 1) {
      return { kicker: { he: hp[0], en: ep[0] }, primary: hp[hp.length - 1], secondary: ep.slice(1).join(": ") };
    }
    return { kicker: null, primary: he, secondary: work.title };
  }
  return { kicker: null, primary: work.title, secondary: null };
}

/**
 * The exact base reference a structured scope covers, as digits and an en dash only (no wording):
 * "2a", "2a–3b", "2", "2:1–3", "1:5–2:3". Bavli amudim follow the page language (Hebrew in Hebrew).
 * An unfixed amud shows the daf alone, never an amud that was not verified.
 */
export function scopeLabel(scope: ResourceScope, locale: string): string {
  if (scope.scheme === "bavli") {
    const one = (p: { daf: number; amud: "a" | "b" | null }) =>
      p.amud ? refLabel(`${p.daf}${p.amud}`, locale, "bavli") : locale === "he" ? toHebrewNumeral(p.daf) : String(p.daf);
    const a = one(scope.from), b = one(scope.to);
    return a === b ? a : `${a}\u2013${b}`;
  }
  if (scope.scheme !== "numeric") return "";
  const a = scope.from.join(":"), b = scope.to.join(":");
  if (a === b) return a;
  const same = scope.from.length === scope.to.length && scope.from.slice(0, -1).every((n, i) => n === scope.to[i]);
  return same ? `${a}\u2013${scope.to.at(-1)}` : `${a}\u2013${b}`;
}

/** Titles for a work shown inside its own subject, where the subject already says "Mishnah" or "Talmud Bavli". */
export function shortWorkTitles(work: Work) {
  const t = workTitles(work);
  const strip = (s: string | null) =>
    s === null
      ? null
      : work.category === "Mishnah"
        ? s.replace(/^(Mishnah|משנה)\s+/, "")
        : work.category === "Gemara"
          ? s.replace(/^(Talmud Bavli:\s*|תלמוד בבלי\s*[—-]\s*)/, "")
          : s;
  return { primary: strip(t.primary) ?? t.primary, secondary: strip(t.secondary) };
}

/**
 * Collection order within a subject, where the catalogue's own editorial order doesn't already read as one traditional
 * sequence. Halacha's collections mix general codes, classical Mitzvos enumerations, the Chabad Rebbeim's own halachic
 * works and contemporary practical guides, catalogued in the order each was added rather than a learning order: general
 * Codes and classical Mitzvos works first (both foundational, pre-Chabad), then the Chabad halachic authorities in their
 * own chronological order (Alter Rebbe, Tzemach Tzedek, Rebbe Rashab), then Practical Halacha last, as applied guidance.
 * Subjects not listed here (Chabad Chassidus's seven-Rebbeim collections included) are already in a correct order as
 * catalogued and are left alone. (Master audit item 19, 2026-12-23.)
 */
const COLLECTION_ORDER: Readonly<Record<string, readonly string[]>> = {
  Halacha: ["Codes", "Mitzvos", "Alter Rebbe", "Tzemach Tzedek", "Rebbe Rashab", "Practical Halacha"],
};

/** Works of one subject grouped by their collection (Chumash/Neviim/Kesuvim, the Sedarim, the Rebbeim), in catalogue
 *  order unless COLLECTION_ORDER names a different sequence for that subject. A subject is grouped only when every
 *  work carries a collection and there is more than one; otherwise one unlabelled group. */
export function groupByCollection(works: Work[]): { collection: string | null; works: Work[] }[] {
  const sorted = [...works].sort((a, b) => a.order - b.order);
  const names = [...new Set(sorted.map((w) => w.collection))];
  if (names.length < 2 || sorted.some((w) => !w.collection)) return [{ collection: null, works: sorted }];
  const rank = COLLECTION_ORDER[sorted[0].category];
  const ordered = rank ? [...names].sort((a, b) => {
    const ra = rank.indexOf(a as string), rb = rank.indexOf(b as string);
    return (ra === -1 ? rank.length : ra) - (rb === -1 ? rank.length : rb);
  }) : names;
  return ordered.map((c) => ({ collection: c, works: sorted.filter((w) => w.collection === c) }));
}

/** Subject order approved by the owner for navigation, filters and grouping. Unknown subjects follow in catalogue order. */
/** Subjects offered with the other learning resources rather than among the main subjects. Their pages, search and addresses are unchanged. */
export const SUPPLEMENTARY_SUBJECTS: readonly string[] = ["Tefillah"];
/** Sefarim put forward at the top of a subject page: canonical work ids, in this order. */
export const KEY_WORKS: Readonly<Record<string, readonly string[]>> = { Halacha: ["W0178", "W0143", "W0179"] };
export const SUBJECT_ORDER = ["Tanach", "Mishnah", "Tosefta", "Gemara", "Halacha", "Rambam", "Midrash", "Chabad Chassidus", "Chassidus", "Kabbalah", "Mussar and Hashkafa", "Tefillah"];

export function sortSubjects<T extends string>(categories: readonly T[]): T[] {
  const rank = (c: string) => {
    const i = SUBJECT_ORDER.indexOf(c);
    return i === -1 ? SUBJECT_ORDER.length : i;
  };
  return [...categories].sort((a, b) => rank(a) - rank(b));
}

/** Plural of the outer numeric unit (the one a chapter-range spans), by category: Simanim for Halacha, Perakim elsewhere. */
const OUTER_UNIT_PLURAL: Record<string, [string, string]> = {
  Halacha: ["סימנים", "Simanim"],
  default: ["פרקים", "Perakim"],
};

/**
 * Canonical Hebrew and transliterated title for a resource card, built only from the catalogued work names and the
 * association's structured reference: "בראשית — פרק א׳" / "Bereishis — Perek 1". Never invented: a reference that is not
 * structured (commentaries, unparsed labels) returns null and the card keeps its catalogued presentation.
 */
export function canonicalCardTitle(work: Work, association: Association): { hebrew: string; latin: string } | null {
  if (!work.hebrewTitle) return null;
  const sc = association.scope;
  const full = { hebrew: work.hebrewTitle, latin: work.title };
  if (!sc) return association.relationship === "work_landing" ? full : null;
  const short = shortWorkTitles(work);
  const name = { hebrew: short.primary, latin: short.secondary ?? work.title };
  const join = (h: string, l: string) => ({ hebrew: `${name.hebrew} — ${h}`, latin: `${name.latin} — ${l}` });
  if (sc.scheme === "numeric") {
    const [from, to] = [sc.from, sc.to];
    const same = from.length === to.length && from.every((n, i) => n === to[i]);
    if (from.length === 1 && to.length === 1) {
      if (same) return join(numericRefLabel(work, from)!.hebrew, numericRefLabel(work, from)!.latin);
      // A range of the outer unit: Perakim for Tanach/Mishnah, Simanim for Halacha, else Perakim — the plural of
      // whichever word numericRefLabel would use for a single one of these (Master audit item C1, 2026-12-23).
      const [hePlural, latinPlural] = OUTER_UNIT_PLURAL[work.category] ?? OUTER_UNIT_PLURAL.default;
      return join(`${hePlural} ${toHebrewNumeral(from[0])}–${toHebrewNumeral(to[0])}`, `${latinPlural} ${from[0]}–${to[0]}`);
    }
    if (same) {
      const ref = numericRefLabel(work, from);
      return ref ? join(ref.hebrew, ref.latin) : null;
    }
    return null;
  }
  if (sc.scheme === "bavli") {
    const lab = (p: { daf: number; amud: "a" | "b" | null }) => ({
      h: p.amud ? hebrewDafLabel(p.daf, p.amud) : toHebrewNumeral(p.daf),
      l: `${p.daf}${p.amud ?? ""}`,
    });
    const a = lab(sc.from);
    const b = lab(sc.to);
    return a.l === b.l ? join(`דף ${a.h}`, `Daf ${a.l}`) : join(`דף ${a.h}–${b.h}`, `Daf ${a.l}–${b.l}`);
  }
  return null;
}

/** The traditional unit words for a numeric place: Perek/Possuk (Tanach), Perek/Mishnah (Mishnah), Siman/Se'if (Halacha), else Perek only.
 *  Hebrew uses Hebrew numerals; the Latin form keeps the traditional transliterated terms. Null when the unit is not clear. */
export function numericRefLabel(work: Pick<Work, "category">, parts: readonly number[]): { hebrew: string; latin: string } | null {
  const units: Record<string, [string, string][]> = {
    Tanach: [["פרק", "Perek"], ["פסוק", "Possuk"]],
    Mishnah: [["פרק", "Perek"], ["משנה", "Mishnah"]],
    Halacha: [["סימן", "Siman"], ["סעיף", "Se'if"]],
  };
  const set = units[work.category] ?? [["פרק", "Perek"]];
  if (parts.length < 1 || parts.length > set.length) return null;
  return {
    hebrew: parts.map((n, i) => `${set[i][0]} ${toHebrewNumeral(n)}`).join(" "),
    latin: parts.map((n, i) => `${set[i][1]} ${n}`).join(", "),
  };
}

/** Established Hebrew names of catalogue sections (the catalogue key stays the Latin name, so links and mappings are unchanged).
 *  Hebrew pages show the Hebrew name alone; other languages show Hebrew first, then the transliteration. Unlisted sections keep their catalogued name. */
const SECTION_HEBREW: Record<string, string> = {
  "Likutei Amarim": "לקוטי אמרים",
  "Shaar Hayichud Vehaemunah": "שער היחוד והאמונה",
  "Iggeres Hateshuvah": "אגרת התשובה",
  Devarim: "דברים",
  "Tractate Shabbata": "מסכתא דשבתא",
  // Labels approved by the owner, 2026-12-17.
  "Orach Chaim": "אורח חיים",
  "Yoreh Deah": "יורה דעה",
  "Even HaEzer": "אבן העזר",
  "Choshen Mishpat": "חושן משפט",
};
/** Latin form shown beside the Hebrew where it differs from the catalogue key. */
const SECTION_LATIN: Record<string, string> = { "Tractate Shabbata": "Masechta DeShabbata" };
export function sectionLabel(locale: string, section: string, approved: Record<string, { he: string; latin: string }> = {}): string {
  const extra = Object.hasOwn(approved, section) ? approved[section] : undefined;
  const he = SECTION_HEBREW[section] ?? extra?.he;
  if (!he) return section;
  return locale === "he" ? he : `${he} — ${SECTION_LATIN[section] ?? extra?.latin ?? section}`;
}
