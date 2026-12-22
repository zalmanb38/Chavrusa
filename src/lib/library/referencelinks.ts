// Derived reference links ("Direct link").
//
// A learner asks for a place (Genesis 50:26). If the work has a verified structure table and the place lies inside
// it, this builds the one deterministic provider URL for exactly that place. The link is never stored as a catalogue
// resource, never given a catalogue id and never counted: counts, section headings and format counts use stored
// resources only. Anything else yields null: no link for an out-of-range place, an unsupported unit (a portion, a
// section, a third number), an unknown work or an unverified provider, and never a whole-Sefer fallback.
//
// Only integers that passed the bounds reach the URL. The slug comes from the verified structure table (never from the
// request) and must equal the Sefaria landing page of a visible stored resource of the same work, so the link can only
// ever point at the work the catalogue already shows.
//
// Structure kinds are implemented for every reference shape the Library will need (chapter:verse, chapter:mishnah,
// chapter:halacha, amud), but only works that appear in structures.json are enabled. Phase 1 ships the five Chumashim.

import type { ReferenceRequest, Resource, ResourceScope } from "./types";
import { dafKey } from "./reference";

/** One separately numbered part of a work (Orach Chaim ...). 0 marks a Siman the source does not have. */
export interface SectionStructure {
  slug: string;
  /** 1: Siman only. 2: Siman and Se'if. */
  levels: 1 | 2;
  chapters: number[];
}

export type StructureEntry =
  | { slug: string; kind: "sections"; sections: Record<string, SectionStructure> }
  | { slug: string; kind: "chapter-verse" | "chapter-mishnah" | "chapter-halacha"; chapters: number[] }
  | { slug: string; kind: "amud"; first: [number, "a" | "b"]; last: [number, "a" | "b"]; absent?: string[] };

export interface Structures {
  schema: "chavrusa-library-structures-1";
  provider: "Sefaria";
  works: Record<string, StructureEntry>;
}

export interface DerivedLink {
  provider: "Sefaria" | "Chabad.org";
  url: string;
  /** Exactly the requested place; a derived link never claims more. */
  scope: Exclude<ResourceScope, { scheme: "unparsed" }>;
  /** Short digits-only label, e.g. "50:26" or "2a". */
  key: string;
}

export const DERIVED_PROVIDER = "Sefaria" as const;
const SLUG = /^[A-Za-z0-9_,'()\-]{1,80}$/;
const HOST = "https://www.sefaria.org/";
const DERIVED_ID = "derived:";

const WORK_ID = /^W\d{4,6}$/;
const MAX_UNIT = 9999;

/** Own-property lookup: "__proto__", "constructor" and the like can never name a structure. */
function entryOf(s: Structures, workId: string): StructureEntry | undefined {
  return typeof workId === "string" && Object.hasOwn(s.works, workId) ? s.works[workId] : undefined;
}

export type Check = { ok: true } | { ok: false; reason: "no-structure" | "out-of-range" | "unsupported" };

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1;

/** A well-formed structure entry: positive integer counts only, a safe slug. Anything else is treated as "no structure". */
export function validStructure(e: StructureEntry | undefined): e is StructureEntry {
  if (!e || typeof e.slug !== "string" || !SLUG.test(e.slug)) return false;
  if (e.kind === "sections") {
    const parts = e.sections && typeof e.sections === "object" ? Object.values(e.sections) : [];
    return parts.length > 0 && parts.every((p) => Boolean(p) && typeof p.slug === "string" && SLUG.test(p.slug) && (p.levels === 1 || p.levels === 2) && Array.isArray(p.chapters) && p.chapters.length > 0 && p.chapters.every((n) => n === 0 || isCount(n)));
  }
  if (e.kind === "amud") {
    return isCount(e.first?.[0]) && isCount(e.last?.[0]) && (e.first[1] === "a" || e.first[1] === "b") && (e.last[1] === "a" || e.last[1] === "b");
  }
  return (e.kind === "chapter-verse" || e.kind === "chapter-mishnah" || e.kind === "chapter-halacha") && Array.isArray(e.chapters) && e.chapters.length > 0 && e.chapters.every(isCount);
}

/** The whole table is well-formed: known schema and provider, plain object, work-id keys, every entry valid. One bad entry refuses the table. */
export function validStructures(s: unknown): s is Structures {
  const t = s as Structures | null;
  if (!t || typeof t !== "object" || t.schema !== "chavrusa-library-structures-1" || t.provider !== DERIVED_PROVIDER) return false;
  if (!t.works || typeof t.works !== "object" || Array.isArray(t.works)) return false;
  const keys = Object.keys(t.works);
  return keys.length > 0 && keys.every((k) => WORK_ID.test(k) && validStructure(t.works[k]));
}

const unit = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= MAX_UNIT;

/** Runtime request shape: known scheme, work id string, 1-2 positive integers (numeric) or a daf and amud (bavli). Nothing else reaches a URL. */
export function validRequest(r: unknown): r is ReferenceRequest {
  const q = r as ReferenceRequest | null;
  if (!q || typeof q !== "object" || typeof q.workId !== "string" || !WORK_ID.test(q.workId)) return false;
  if (q.scheme === "bavli") return unit(q.daf) && (q.amud === "a" || q.amud === "b");
  if (q.scheme === "numeric") return Array.isArray(q.parts) && q.parts.length >= 1 && q.parts.length <= 2 && q.parts.every(unit);
  return false;
}

/** Is this request inside the verified structure? "no-structure": nothing is known about this work, so nothing is claimed. */
export function checkRequest(workId: string, request: ReferenceRequest, s: Structures): Check {
  if (!validStructures(s)) return { ok: false, reason: "no-structure" };
  const e = entryOf(s, workId);
  if (!validStructure(e)) return { ok: false, reason: "no-structure" };
  if (!validRequest(request) || request.workId !== workId) return { ok: false, reason: "unsupported" };
  if (e.kind === "sections") {
    if (request.scheme !== "numeric" || request.portion !== undefined || !request.section || !Object.hasOwn(e.sections, request.section)) return { ok: false, reason: "unsupported" };
    const part = e.sections[request.section];
    const [c, u] = request.parts;
    if (request.parts.length > part.levels) return { ok: false, reason: "unsupported" };
    if (c > part.chapters.length || part.chapters[c - 1] === 0 || (u !== undefined && u > part.chapters[c - 1])) return { ok: false, reason: "out-of-range" };
    return { ok: true };
  }
  if (request.scheme === "bavli") {
    if (e.kind !== "amud") return { ok: false, reason: "unsupported" };
    const at = request.daf * 2 + (request.amud === "b" ? 1 : 0);
    const lo = e.first[0] * 2 + (e.first[1] === "b" ? 1 : 0);
    const hi = e.last[0] * 2 + (e.last[1] === "b" ? 1 : 0);
    const gone = e.absent?.includes(`${request.daf}${request.amud}`) === true;
    return !gone && Number.isInteger(request.daf) && at >= lo && at <= hi ? { ok: true } : { ok: false, reason: "out-of-range" };
  }
  if (e.kind === "amud") return { ok: false, reason: "unsupported" };
  if (request.section || request.portion !== undefined) return { ok: false, reason: "unsupported" };
  const [c, u, ...rest] = request.parts;
  if (rest.length > 0) return { ok: false, reason: "unsupported" };
  if (!Number.isInteger(c) || c < 1 || c > e.chapters.length) return { ok: false, reason: "out-of-range" };
  if (u !== undefined && (!Number.isInteger(u) || u < 1 || u > e.chapters[c - 1])) return { ok: false, reason: "out-of-range" };
  return { ok: true };
}

/** Verified verse (or mishnah / halacha) count of a chapter, or null when the work has no verified chapter structure. */
export function chapterUnits(s: Structures, workId: string, chapter: number): number | null {
  if (!validStructures(s)) return null;
  const e = entryOf(s, workId);
  if (!validStructure(e) || e.kind === "amud" || e.kind === "sections" || !unit(chapter) || chapter > e.chapters.length) return null;
  return e.chapters[chapter - 1];
}

function safeDecode(url: string): string | null {
  try {
    return decodeURIComponent(url);
  } catch {
    return null;
  }
}

/** Slug of the Sefaria landing page of this work among the given (visible) resources, or null. */
export function sefariaLandingSlug(resources: readonly Resource[], workId: string): string | null {
  for (const r of resources) {
    if (r.provider !== DERIVED_PROVIDER || !r.url.startsWith(HOST)) continue;
    if (!r.associations.some((a) => a.workId === workId && a.relationship === "work_landing")) continue;
    try {
      return decodeURIComponent(r.url.slice(HOST.length));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * A withdrawn destination is never rebuilt: the same URL, or an exact Sefaria primary-text resource of the same work for
 * the same place, that was individually withdrawn blocks the Direct link.
 */
export function isWithdrawnDestination(link: DerivedLink, workId: string, withdrawn: readonly Resource[]): boolean {
  return withdrawn.some(
    (r) =>
      r.url === link.url ||
      (r.provider === DERIVED_PROVIDER &&
        r.associations.some(
          (a) => a.workId === workId && a.scope && JSON.stringify(a.scope) === JSON.stringify(link.scope),
        )),
  );
}

/**
 * The derived link for exactly the requested place, or null. `visible` is the set of resources the page can show
 * (after withdrawals): the structure's slug must equal the Sefaria landing of one of them, so a withdrawn or
 * unverified provider can never produce a link.
 */
export function deriveReferenceLink(
  workId: string,
  request: ReferenceRequest,
  s: Structures,
  visible: readonly Resource[],
  withdrawn: readonly Resource[] = [],
): DerivedLink | null {
  if (!checkRequest(workId, request, s).ok) return null;
  const e = entryOf(s, workId)!;
  const landing = sefariaLandingSlug(visible, workId);
  let link: DerivedLink;
  if (e.kind === "sections") {
    const q = request as Extract<ReferenceRequest, { scheme: "numeric" }>;
    const part = e.sections[q.section!];
    // The part must be shown by the catalogue itself: a stored Sefaria page of this work at or inside that address, or a part of the
    // same Sefaria book as the work's landing page ("Tur,_Yoreh_De'ah" under "Tur").
    const page = HOST + part.slug;
    const ownPage = visible.some((r) => {
      const u = r.provider === DERIVED_PROVIDER ? safeDecode(r.url) : null;
      // The part's own address, or a numbered page inside it ("Bereshit_Rabbah.1").
      return (u === page || u?.startsWith(`${page}.`) === true) && r.associations.some((a) => a.workId === workId);
    });
    if (!ownPage && !(landing === e.slug && part.slug.startsWith(`${e.slug},_`))) return null;
    const parts = q.parts;
    link = { provider: DERIVED_PROVIDER, url: `${HOST}${part.slug}.${parts.join(".")}`, scope: { scheme: "numeric", from: [...parts], to: [...parts], section: q.section }, key: parts.join(":") };
    return isWithdrawnDestination(link, workId, withdrawn) ? null : link;
  }
  if (landing !== e.slug) return null;
  if (request.scheme === "bavli") {
    const key = dafKey(request.daf, request.amud);
    link = { provider: DERIVED_PROVIDER, url: `${HOST}${e.slug}.${key}`, scope: { scheme: "bavli", from: { daf: request.daf, amud: request.amud }, to: { daf: request.daf, amud: request.amud } }, key };
  } else {
    const parts = request.parts;
    link = { provider: DERIVED_PROVIDER, url: `${HOST}${e.slug}.${parts.join(".")}`, scope: { scheme: "numeric", from: [...parts], to: [...parts] }, key: parts.join(":") };
  }
  return isWithdrawnDestination(link, workId, withdrawn) ? null : link;
}

/** Id of the synthetic card. The colon can never occur in a catalogue (R0001, I01) or Learning Center id, so it cannot collide with a stored or saved resource. */
export function derivedId(workId: string, key: string): string {
  return `${DERIVED_ID}${workId}:${key}`;
}

export function isDerivedId(id: string): boolean {
  return id.startsWith(DERIVED_ID);
}
