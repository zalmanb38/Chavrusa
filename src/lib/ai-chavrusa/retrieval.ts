// Retrieval over the approved Torah Library projection. The assistant is
// grounded only in catalogue entries (titles, references, providers, links):
// no publisher text is ever read, stored, indexed or sent. The server, not
// the model, decides which sources exist and what their links are.

import { normalizeTitle, searchWithReference, searchWorks, type Index } from "../library/search";
import { workSlug } from "../library/view";
import type { Projection, Resource, Work } from "../library/types";

export interface Source {
  /** Short id the model cites ("S1"). */
  id: string;
  kind: "work" | "resource";
  title: string;
  hebrewTitle: string | null;
  category: string | null;
  /** Work sources: internal library path without locale. Resources: https URL. */
  href: string;
  provider: string | null;
  format: string | null;
  referenceLabel: string | null;
  /** Verified language of a resource (e.g. "en", "he"); null when not verified. */
  language: string | null;
  /** Where the catalogue lists it for the sefer: main text, commentary, translation or additional learning. */
  role: "main" | "commentary" | "targum" | "additional" | null;
}

export const MAX_WORKS = 4;
export const MAX_RESOURCES_PER_WORK = 3;
/** Fewer each, so every starting point fits within MAX_SOURCES. */
const MAX_RESOURCES_PER_STARTER = 2;
export const MAX_SOURCES = 12;

const STOP = new Set(["the", "a", "an", "of", "in", "on", "for", "to", "and", "is", "what", "where", "how", "do", "does", "i", "my", "me", "with", "about", "find", "learn", "study", "explain", "help"]);

/**
 * Starting points for a member who names no sefer ("How do I begin learning
 * Torah?"). An editorial choice: change it only with Zalman's approval. Works
 * missing from the catalogue are skipped.
 */
export const STARTER_WORK_IDS = ["W0001", "W0104", "W0179", "W0177"];

/** Words that say nothing about which sefer or topic is meant (normalized form, en/he/fr/es). */
const GENERIC = new Set([
  ...STOP,
  ..."torah learning learner learned studying begin beginning beginner beginners start starting started new newcomer first step steps where when which should can could would want like need please am im be ive never before no not any some something anything background experience know knowledge nothing little bit at all from scratch jewish judaism yiddishkeit good best way place basic basics sefer seforim sefarim book books text texts chavrusa partner together us we you your it this that have has had there or suggest recommend tell show give us somewhere today day daily".split(" ").filter((x) => x !== "or"),
  ..."איך כיצד מה איפה היכן מאיפה מהיכן אני אנחנו רוצה רוצים להתחיל מתחיל מתחילים מתחילה התחלה ללמוד לימוד תורה התורה חדש חדשה בלימוד לי של את עם אין רקע ידע ספר ספרים כדאי אפשר צריך הכי טוב מומלץ חברותא".split(" "),
  ..."à en et pour comment par où ou commencer débuter debuter débutant debutant étudier etudier apprendre étude etude la le les l de du des d un une je j veux voudrais souhaite suis nouveau nouvelle dois puis quoi quel quelle livre livres sans aucune connaissance connaissances torah tora".split(" "),
  ..."en y para cómo como por dónde donde empezar empiezo comenzar comienzo principiante estudiar estudio aprender el la los las de del un una yo quiero quisiera soy nuevo nueva debo puedo qué que cuál cual libro libros sin conocimientos torá tora".split(" "),
]);
const BEGINS = /\b(begin\w*|start\w*|beginner\w*|new to|commencer|d[eé]but\w*|empezar|empiezo|comenzar|principiante)\b|להתחיל|מתחיל|התחלה/i;

/** True when the question names no sefer or topic at all, so a title search would only mislead. */
export function isGeneralQuestion(question: string): boolean {
  const words = normalizeTitle(question).split(" ").filter(Boolean);
  return words.length > 0 && words.every((x) => GENERIC.has(x));
}

/** The chapter or daf number in a short reference ("Perek 2", "2a", "2"), or null. */
function referenceNumber(reference: string | undefined): number | null {
  const m = /^\D*(\d{1,3})(?!\d)/.exec(reference ?? "");
  return m ? Number(m[1]) : null;
}

/** 0 when the resource is for exactly that chapter or daf, 1 when its range includes it, 2 for the whole sefer, 3 for elsewhere. */
function placeRank(r: Resource, workId: string, wanted: number | null): number {
  if (wanted === null) return 0;
  const here = r.associations.filter((a) => a.workId === workId);
  const ranks = here.map(({ scope }) => {
    if (!scope) return 2;
    if (scope.scheme === "unparsed") return 3;
    const [from, to] = scope.scheme === "bavli" ? [scope.from.daf, scope.to.daf] : [scope.from[0], scope.to[0]];
    if (from > wanted || to < wanted) return 3;
    return from === to ? 0 : 1;
  });
  return Math.min(3, ...ranks);
}

/** Candidate title phrases: the whole question, then every 1-4 word window. */
function phrases(question: string): string[] {
  const words = normalizeTitle(question).split(" ").filter(Boolean);
  const out = new Set<string>();
  if (words.length > 0 && words.length <= 6) out.add(words.join(" "));
  for (let size = Math.min(4, words.length); size >= 1; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const slice = words.slice(i, i + size);
      if (slice.every((w) => STOP.has(w))) continue;
      if (size === 1 && (STOP.has(slice[0]) || slice[0].length < 3)) continue;
      out.add(slice.join(" "));
    }
  }
  return [...out];
}

export interface Scope {
  /** A library work the member is studying (validated against the catalogue). */
  workId?: string;
  /** Free-text chapter or daf; used only to prefer resources the catalogue places there. */
  reference?: string;
}

/** Lower is better: the main text first, then the member's own language, never by title or recency alone. */
function rank(r: Resource, workId: string, locale?: string): number {
  const role = r.associations.find((a) => a.workId === workId)?.role ?? null;
  const roleRank = role === "main" ? 0 : role === null ? 1 : 2;
  const langRank = locale && r.language === locale ? 0 : r.language === "en" || r.language === "he" ? 1 : 2;
  return roleRank * 10 + langRank;
}

interface Found {
  works: Map<string, Work>;
  /** Chapter or daf asked for, per work id. */
  places: Map<string, number>;
  /** True when the works are suggested starting points, not matches for something the member named. */
  starters: boolean;
}

function findWorks(index: Index, question: string, scope?: Scope): Found {
  const works = new Map<string, Work>();
  const places = new Map<string, number>();
  // A chosen sefer always comes first and is never guessed from the text.
  const chosen = scope?.workId ? index.entries.find((e) => e.work.id === scope.workId)?.work : undefined;
  if (chosen) {
    works.set(chosen.id, chosen);
    const place = referenceNumber(scope?.reference);
    if (place !== null) places.set(chosen.id, place);
  }
  const general = !chosen && isGeneralQuestion(question);
  for (const phrase of general ? [] : phrases(question)) {
    const result = searchWithReference(index, phrase);
    const hits = result.reference ? [result.reference.work] : searchWorks(index, phrase).slice(0, 2);
    const place = referenceNumber(result.reference?.raw);
    if (result.reference && place !== null && !places.has(result.reference.work.id)) places.set(result.reference.work.id, place);
    for (const work of hits) {
      if (!works.has(work.id)) works.set(work.id, work);
      if (works.size >= MAX_WORKS) break;
    }
    if (works.size >= MAX_WORKS) break;
  }
  // No sefer named, or a beginner who worded it differently: a starting point, not "not found".
  const starters = works.size === 0 && (general || BEGINS.test(question));
  if (starters) {
    for (const id of STARTER_WORK_IDS) {
      const work = index.entries.find((e) => e.work.id === id)?.work;
      if (work) works.set(work.id, work);
    }
  }
  return { works, places, starters };
}

/** Whether the answer should offer starting points because the member named nothing the Library has. */
export function offersStarters(index: Index, question: string, scope?: Scope): boolean {
  return findWorks(index, question, scope).starters;
}

export function retrieveSources(projection: Projection, index: Index, question: string, scope?: Scope, locale?: string): Source[] {
  const { works: found, places, starters } = findWorks(index, question, scope);

  const byWork = new Map<string, Resource[]>();
  for (const r of projection.resources) {
    if (!/^https:\/\//.test(r.url)) continue;
    for (const a of r.associations) {
      if (!found.has(a.workId)) continue;
      const list = byWork.get(a.workId) ?? [];
      list.push(r);
      byWork.set(a.workId, list);
    }
  }

  const sources: Source[] = [];
  const push = (s: Omit<Source, "id">) => {
    if (sources.length < MAX_SOURCES) sources.push({ id: `S${sources.length + 1}`, ...s });
  };
  for (const work of found.values()) {
    push({
      kind: "work",
      title: work.title,
      hebrewTitle: work.hebrewTitle,
      category: work.category,
      href: `/library/${workSlug(work)}`,
      provider: null,
      format: null,
      referenceLabel: null,
      language: null,
      role: null,
    });
    const wanted = places.get(work.id) ?? null;
    const list = (byWork.get(work.id) ?? [])
      .slice()
      .sort((a, b) => placeRank(a, work.id, wanted) - placeRank(b, work.id, wanted) || rank(a, work.id, locale) - rank(b, work.id, locale) || a.order - b.order || a.id.localeCompare(b.id))
      .slice(0, starters ? MAX_RESOURCES_PER_STARTER : MAX_RESOURCES_PER_WORK);
    for (const r of list) {
      const assoc = r.associations.find((a) => a.workId === work.id);
      push({
        kind: "resource",
        title: r.title,
        hebrewTitle: null,
        category: work.category,
        href: r.url,
        provider: r.provider,
        format: r.format,
        referenceLabel: assoc?.referenceLabel ?? null,
        language: r.language,
        role: assoc?.role ?? null,
      });
    }
  }
  return sources;
}

/** The sources as the compact block the model sees. Metadata only. */
export function sourcesBlock(sources: readonly Source[]): string {
  return sources
    .map((s) =>
      [
        s.id,
        s.kind,
        JSON.stringify(s.title),
        s.hebrewTitle ? JSON.stringify(s.hebrewTitle) : "",
        s.category ?? "",
        s.provider ?? "",
        s.format ?? "",
        s.referenceLabel ?? "",
        s.language ?? "",
        s.role ?? "",
      ].join(" | "),
    )
    .join("\n");
}
