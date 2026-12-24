// Local, deterministic title search over the approved projection.
//
// Ranking: exact title or alias (every tie kept), prefix, all tokens present,
// then author / collection. Within a tier, editorial order then work ID. No
// fuzzy matching, no popularity. A trailing reference ("Berachos 2a") is
// split off and parsed separately; normalization is applied to titles only,
// never to the reference.

import { parseNumericInput, parseReferenceInput, type ParsedInput } from "./reference";
import type { Resource, Work } from "./types";

export const MAX_QUERY = 80;

/** NFKC, case-fold, drop Hebrew points/cantillation, unify quotes, trim. */
export function normalizeTitle(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, "")
    .replace(/[\u05f3\u05f4\u2018\u2019\u201c\u201d'"`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * A spelling-independent key for one Latin word, so common transliterations meet: Berachos / Brachos / Berakhot, Shabbos / Shabbat,
 * Chanukah / Hanukkah. Consonant skeleton after folding kh/ch/h, ck/k, tz/ts, doubled letters and a final -os/-ot/-as/-at. Hebrew
 * and other scripts are returned unchanged, so this never touches a Hebrew query.
 */
export function translitKey(word: string): string {
  if (!/^[a-z]+$/.test(word)) return word;
  const w = word
    .replace(/(?:ois|os|ot|as|at|ath|oth)$/, "S")
    .replace(/kh|ch|h/g, "c")
    .replace(/ck|q|k/g, "k")
    .replace(/ts|tz|z/g, "z")
    .replace(/(.)\1+/g, "$1");
  return w.replace(/[aeiouy]/g, "");
}

interface Entry {
  work: Work;
  /** Normalized title, Hebrew title and aliases. */
  names: string[];
  other: string;
  /** Normalized original and Hebrew titles of the work's resources: found by name, ranked below the work's own names. */
  resourceNames: string[];
}

export interface Index {
  entries: Entry[];
}

/** "Talmud Bavli: Berachos" is also known by its last segment, "Berachos". */
function withSegments(title: string): string[] {
  const parts = title.split(/\s[—–-]\s|:\s/).map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? [title, parts[parts.length - 1]] : [title];
}

export function buildIndex(works: readonly Work[], resources: readonly Resource[] = [], categoryNames: Readonly<Record<string, readonly string[]>> = {}): Index {
  const byWork = new Map<string, Set<string>>();
  for (const r of resources) {
    for (const a of r.associations) {
      const set = byWork.get(a.workId) ?? new Set<string>();
      for (const t of [r.title, r.hebrewTitle ?? ""]) {
        const n = normalizeTitle(t);
        if (n) set.add(n);
      }
      byWork.set(a.workId, set);
    }
  }
  return {
    entries: works.map((work) => ({
      resourceNames: [...(byWork.get(work.id) ?? [])],
      work,
      names: [...new Set([work.title, work.hebrewTitle ?? "", ...work.aliases].flatMap(withSegments))]
        .map(normalizeTitle)
        .filter(Boolean),
      other: normalizeTitle([work.author ?? "", work.collection ?? "", work.category, ...(categoryNames[work.category] ?? [])].join(" ")),
    })),
  };
}

type Tier = 0 | 1 | 2 | 3 | 4;

function tierOf(entry: Entry, q: string, tokens: string[]): Tier | null {
  if (entry.names.includes(q)) return 0;
  if (entry.names.some((n) => n.startsWith(q))) return 1;
  if (entry.names.some((n) => tokens.every((t) => n.split(" ").some((w) => w.startsWith(t))))) {
    return 2;
  }
  if (entry.other && tokens.every((t) => entry.other.includes(t))) return 3;
  // A resource's own title, original or Hebrew (a phrase, or every word starting a word of it): the work is found, ranked last.
  if (entry.resourceNames.some((n) => n.includes(q) || tokens.every((t) => n.split(" ").some((w) => w.startsWith(t))))) return 4;
  return null;
}

export function searchWorks(index: Index, query: string): Work[] {
  const q = normalizeTitle(query.slice(0, MAX_QUERY));
  if (!q) return [];
  const tokens = q.split(" ");
  const hits: { entry: Entry; tier: Tier }[] = [];
  for (const entry of index.entries) {
    const tier = tierOf(entry, q, tokens);
    if (tier !== null) hits.push({ entry, tier });
  }
  if (hits.length === 0) {
    // No exact, prefix, token or author match: try the same words in other common transliterations (never fuzzy, never Hebrew).
    const qk = tokens.map(translitKey);
    if (qk.every((k) => k.length >= 2)) {
      for (const entry of index.entries) {
        const hit = entry.names.some((n) => {
          const nk = n.split(" ").map(translitKey);
          return qk.every((k) => nk.includes(k));
        });
        if (hit) hits.push({ entry, tier: 3 });
      }
    }
  }
  hits.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.entry.work.order - b.entry.work.order ||
      a.entry.work.id.localeCompare(b.entry.work.id),
  );
  return hits.map((h) => h.entry.work);
}

function referenceFits(work: Work, parsed: ParsedInput): boolean {
  if (parsed.kind === "daf") return work.scheme === "bavli";
  if (parsed.kind === "ambiguous-daf") return work.scheme === "bavli" || work.scheme === "numeric";
  if (parsed.kind === "numeric") return work.scheme === "numeric";
  return work.scheme !== null;
}

export interface QueryResult {
  works: Work[];
  /** A reference found at the end of the query, with the work it belongs to. */
  reference: { work: Work; parsed: ParsedInput; raw: string } | null;
  /**
   * The same name is two kinds of work (Mishnah and Bavli Berachos) and the
   * reference alone does not say which. Never guessed: the learner chooses.
   */
  ambiguous?: { raw: string; options: { work: Work; ref: string }[] };
}

/**
 * Split "Berachos 2a" into a work and a reference. Tries every split point,
 * longest title first; the reference is kept only if it parses.
 */
export function searchWithReference(index: Index, query: string): QueryResult {
  const text = query.slice(0, MAX_QUERY).trim();
  const words = text.split(/\s+/);
  for (let cut = words.length - 1; cut >= 1; cut--) {
    const titlePart = words.slice(0, cut).join(" ");
    const refPart = words.slice(cut).join(" ");
    let parsed: ParsedInput = parseReferenceInput(refPart);
    if (parsed.kind === "unsupported") {
      const n = parseNumericInput(refPart);
      if (n.kind !== "numeric") continue;
      parsed = n;
    }
    const works = searchWorks(index, titlePart).filter((w) => {
      const q = normalizeTitle(titlePart);
      return index.entries.find((e) => e.work.id === w.id)!.names.includes(q);
    });
    if (works.length >= 1) {
      // A daf only means something in a Bavli tractate; "Berachos 2a" must not
      // land on the Mishnah. If no work fits the reference, there is no
      // reference, and the learner gets the works alone.
      const fits = works.filter((w) => referenceFits(w, parsed));
      if (fits.length > 1 && (parsed.kind === "ambiguous-daf" || parsed.kind === "perek")) {
        // A bare number or a perek means a daf-in-a-tractate or a chapter,
        // depending on the work. Offer each, with the reference as typed.
        const n = parsed.kind === "perek" ? parsed.perek : parsed.daf;
        return {
          works,
          reference: null,
          ambiguous: {
            raw: refPart,
            options: fits.map((w) => ({ work: w, ref: w.scheme === "numeric" ? String(n) : refPart })),
          },
        };
      }
      if (fits.length > 0) return { works, reference: { work: fits[0], parsed, raw: refPart } };
      // A chapter or chapter:number belongs to works with a numeric scheme
      // ("Tanya 1", "Mishnah Berachos 1:1"). Never guessed for a daf work.
      const num = parseNumericInput(refPart);
      const numFits = works.filter((w) => w.scheme === "numeric");
      if (num.kind === "numeric" && numFits.length > 0) {
        return { works, reference: { work: numFits[0], parsed: num, raw: refPart } };
      }
      continue;
    }
  }
  return { works: searchWorks(index, text), reference: null };
}
