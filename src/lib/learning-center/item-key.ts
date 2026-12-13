// Stable keys for "a thing in the Torah Library" that a member has saved.
//
//   work:W0001            a Sefer
//   resource:R0084        one learning resource
//   pathway:<id>          a guided pathway
//   ref:W0001@2a          a bookmark inside a Sefer (a daf, or chapter[:verse])
//
// The Library catalogue is a static, public file; it is not in the database.
// So a key is only an identity: the database checks its shape, the server
// checks it against the catalogue on every write, and display always
// resolves it afresh. A key whose target has since been withdrawn resolves to
// null and is shown as unavailable, never silently deleted.
//
// Contract: Library IDs are never reused (see test-learning-center.mjs).

import { dafDisplay, numericRefLabel, workSlug } from "../library/view";
import type { Projection, ReferenceRequest, Work } from "../library/types";

export type ItemKind = "work" | "resource" | "pathway" | "ref";

/** Kept equal to the check constraint in migration 0054. */
export const KEY_PATTERN =
  /^(?:work:W[0-9]{4,8}|resource:(?:R[0-9]{4,8}(?:-[A-Z0-9]{1,8})?|I[0-9]{2,6})|pathway:[A-Za-z0-9-]{1,40}|ref:W[0-9]{4,8}@(?:[1-9][0-9]{0,2}[ab]|[1-9][0-9]{0,2}(?::[1-9][0-9]{0,2}){0,2}))$/;

export interface ParsedKey {
  kind: ItemKind;
  id: string;
  /** Present for "ref" keys only: "2a", "3", "3:2". */
  scope?: string;
}

export const workKey = (id: string) => `work:${id}`;
export const resourceKey = (id: string) => `resource:${id}`;
export const pathwayKey = (id: string) => `pathway:${id}`;
export const refKey = (workId: string, scope: string) => `ref:${workId}@${scope}`;

export function parseKey(key: unknown): ParsedKey | null {
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) return null;
  const colon = key.indexOf(":");
  const kind = key.slice(0, colon) as ItemKind;
  const rest = key.slice(colon + 1);
  if (kind === "ref") {
    const at = rest.indexOf("@");
    return { kind, id: rest.slice(0, at), scope: rest.slice(at + 1) };
  }
  return { kind, id: rest };
}

/**
 * The bookmark scope for a reference the Library has already understood, or
 * null when v1 cannot bookmark it (sections and daily portions are not
 * offered, so a key never claims more than the Library can open).
 */
export function refScopeFor(req: ReferenceRequest | null | undefined): string | null {
  if (!req) return null;
  if (req.scheme === "bavli") return `${req.daf}${req.amud}`;
  if (req.section || req.portion !== undefined) return null;
  if (req.parts.length === 0 || req.parts.length > 3) return null;
  return req.parts.join(":");
}

// Canonical forms only (no leading zeros), so one place has exactly one key.
const BAVLI_SCOPE = /^([1-9][0-9]{0,2})([ab])$/;
const NUMERIC_SCOPE = /^[1-9][0-9]{0,2}(?::[1-9][0-9]{0,2}){0,2}$/;

const MAX_BAVLI_DAF = 176;
const MAX_CHAPTER = 150;
const MAX_SUBUNIT = 176;
const MAX_THIRD = 60;

/** A daf/amud inside the work's verified extent (default start 2a; no upper bound unless the catalogue states one). */
function bavliWithinBounds(work: Work, daf: number, amud: "a" | "b"): boolean {
  const b = work.bounds;
  const pos = (d: number, a: "a" | "b") => d * 2 + (a === "b" ? 1 : 0);
  if (pos(daf, amud) < pos(b?.firstDaf ?? 2, b?.firstAmud ?? "a")) return false;
  if (b?.lastDaf !== undefined) return pos(daf, amud) <= pos(b.lastDaf, b.lastAmud ?? "b");
  // No stated extent: no masechta runs past daf 176 (Bava Basra 176b), so that is the sanity ceiling until verified bounds exist.
  return daf <= MAX_BAVLI_DAF;
}

export type ResolvedScope =
  | { scheme: "bavli"; daf: number; amud: "a" | "b" }
  | { scheme: "numeric"; parts: number[] };

export interface ResolvedItem {
  key: string;
  kind: ItemKind;
  /** The Sefer this item belongs to, when it has one. */
  work: Work | null;
  title: { hebrew: string | null; latin: string };
  /** "2a" or "Daf 2a" pieces for bookmarks; null otherwise. */
  scope: ResolvedScope | null;
  scopeLabel: { hebrew: string | null; latin: string } | null;
  /** Provider name for a resource. */
  provider: string | null;
  /** In-site path (no locale) or an external URL. */
  href: string;
  external: boolean;
  category: string | null;
}

// Lookup tables per loaded catalogue, built once, so resolving a key costs the same with 250 or 25,000 Sefarim and resources.
const indexes = new WeakMap<Projection, { works: Map<string, Work>; resources: Map<string, Projection["resources"][number]>; pathways: Map<string, NonNullable<Projection["pathways"]>[number]> }>();
function indexOf(p: Projection) {
  let ix = indexes.get(p);
  if (!ix) {
    ix = {
      works: new Map(p.works.map((w) => [w.id, w])),
      resources: new Map(p.resources.map((r) => [r.id, r])),
      pathways: new Map((p.pathways ?? []).map((x) => [x.id, x])),
    };
    indexes.set(p, ix);
  }
  return ix;
}

/** Resolve a key against the loaded catalogue; null = unknown or withdrawn. */
export function resolveKey(key: string, projection: Projection): ResolvedItem | null {
  const parsed = parseKey(key);
  if (!parsed) return null;
  const ix = indexOf(projection);

  if (parsed.kind === "work") {
    const work = ix.works.get(parsed.id);
    if (!work) return null;
    return {
      key, kind: "work", work,
      title: { hebrew: work.hebrewTitle, latin: work.title },
      scope: null, scopeLabel: null, provider: null,
      href: `/library/${workSlug(work)}`, external: false, category: work.category,
    };
  }

  if (parsed.kind === "ref") {
    const work = ix.works.get(parsed.id);
    if (!work || !parsed.scope) return null;
    let scope: ResolvedScope;
    let scopeLabel: ResolvedItem["scopeLabel"];
    const bavli = BAVLI_SCOPE.exec(parsed.scope);
    if (work.scheme === "bavli" && bavli) {
      const daf = Number(bavli[1]);
      const amud = bavli[2] as "a" | "b";
      if (!bavliWithinBounds(work, daf, amud)) return null;
      scope = { scheme: "bavli", daf, amud };
      const d = dafDisplay(daf, amud);
      scopeLabel = { hebrew: d.hebrew, latin: d.latin };
    } else if (work.scheme === "numeric" && NUMERIC_SCOPE.test(parsed.scope)) {
      // Works with independent sections (Tanya) or daily portions need more than a number to name a place.
      if (work.sections?.length || work.subunits) return null;
      const parts = parsed.scope.split(":").map(Number);
      // The catalogue claims an exact extent for few numeric works, so where it does not, only sanity ceilings
      // apply (no Sefer has more than 150 chapters or 176 verses). Exact per-Sefer limits need verified data.
      const limit = work.bounds?.lastChapter ?? MAX_CHAPTER;
      if (parts[0] > limit || (parts[1] ?? 0) > MAX_SUBUNIT || (parts[2] ?? 0) > MAX_THIRD) return null;
      scope = { scheme: "numeric", parts };
      const plain = numericRefLabel(work, parts);
      scopeLabel = plain ? { hebrew: plain.hebrew, latin: plain.latin } : { hebrew: null, latin: parts.join(":") };
    } else {
      return null;
    }
    return {
      key, kind: "ref", work,
      title: { hebrew: work.hebrewTitle, latin: work.title },
      scope, scopeLabel, provider: null,
      href: `/library/${workSlug(work)}?ref=${encodeURIComponent(parsed.scope)}`,
      external: false, category: work.category,
    };
  }

  if (parsed.kind === "resource") {
    const resource = ix.resources.get(parsed.id);
    if (!resource) return null;
    const workId = resource.associations[0]?.workId;
    const work = workId ? (ix.works.get(workId) ?? null) : null;
    return {
      key, kind: "resource", work,
      title: { hebrew: null, latin: resource.title },
      scope: null, scopeLabel: null, provider: resource.provider,
      href: resource.url, external: true, category: work?.category ?? null,
    };
  }

  const pathway = ix.pathways.get(parsed.id);
  if (!pathway) return null;
  return {
    key, kind: "pathway", work: null,
    title: { hebrew: pathway.hebrewTitle, latin: pathway.title },
    scope: null, scopeLabel: null, provider: null,
    href: `/library/pathway/${pathway.id}`, external: false, category: null,
  };
}
