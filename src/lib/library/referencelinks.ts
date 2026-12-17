// Derived reference links (PROPOSAL PROTOTYPE).
//
// A learner asks for a place (Genesis 50:26, Berakhot 2a). If the work has a
// verified structure table and the place lies inside it, this builds the one
// deterministic provider URL for exactly that place. It is never stored as a
// catalogue resource and never counted. Anything else yields null: no link for
// an out-of-range place, an unsupported scheme or a deeper/other unit, and
// never a whole-Sefer fallback.
//
// Only integers that passed the bounds ever reach the URL; the slug comes from
// the verified structure table, not from the request.

import type { ReferenceRequest, ResourceScope, Work } from "./types";
import { dafKey } from "./reference";

export type StructureEntry =
  | { slug: string; kind: "chapter-verse" | "chapter-mishnah"; chapters: number[] }
  | { slug: string; kind: "chapter-halacha"; chapters: number[] }
  | { slug: string; kind: "amud"; first: [number, "a" | "b"]; last: [number, "a" | "b"] };

export interface Structures {
  schema: "chavrusa-library-structures-1";
  provider: "Sefaria";
  works: Record<string, StructureEntry>;
}

export interface DerivedLink {
  provider: "Sefaria";
  url: string;
  /** Exactly the requested place; a derived link never claims more. */
  scope: Exclude<ResourceScope, { scheme: "unparsed" }>;
  /** Short digits-only label, e.g. "50:26" or "2a". */
  key: string;
}

const SLUG = /^[A-Za-z0-9_,'()\-]{1,80}$/;
const HOST = "https://www.sefaria.org/";

export type Check = { ok: true } | { ok: false; reason: "no-structure" | "out-of-range" | "unsupported" };

/** Is this request inside the verified structure? "no-structure": we know nothing about this work, so nothing is claimed. */
export function checkRequest(work: Pick<Work, "id">, request: ReferenceRequest, s: Structures): Check {
  const e = s.works[work.id];
  if (!e) return { ok: false, reason: "no-structure" };
  if (request.scheme === "bavli") {
    if (e.kind !== "amud") return { ok: false, reason: "unsupported" };
    const at = request.daf * 2 + (request.amud === "b" ? 1 : 0);
    const lo = e.first[0] * 2 + (e.first[1] === "b" ? 1 : 0);
    const hi = e.last[0] * 2 + (e.last[1] === "b" ? 1 : 0);
    return at >= lo && at <= hi ? { ok: true } : { ok: false, reason: "out-of-range" };
  }
  if (e.kind === "amud") return { ok: false, reason: "unsupported" };
  if (request.section || request.portion !== undefined) return { ok: false, reason: "unsupported" };
  const [c, u, ...rest] = request.parts;
  if (rest.length > 0) return { ok: false, reason: "unsupported" };
  if (!Number.isInteger(c) || c < 1 || c > e.chapters.length) return { ok: false, reason: "out-of-range" };
  if (u !== undefined) {
    const max = e.kind === "chapter-halacha" ? e.chapters[c - 1] : e.chapters[c - 1];
    if (!Number.isInteger(u) || u < 1 || u > max) return { ok: false, reason: "out-of-range" };
  }
  return { ok: true };
}

export function deriveReferenceLink(work: Pick<Work, "id">, request: ReferenceRequest, s: Structures): DerivedLink | null {
  const e = s.works[work.id];
  if (!e || !SLUG.test(e.slug) || !checkRequest(work, request, s).ok) return null;
  if (request.scheme === "bavli") {
    const key = dafKey(request.daf, request.amud);
    return { provider: "Sefaria", url: `${HOST}${e.slug}.${key}`, scope: { scheme: "bavli", from: { daf: request.daf, amud: request.amud }, to: { daf: request.daf, amud: request.amud } }, key };
  }
  const parts = request.parts;
  const key = parts.join(":");
  return { provider: "Sefaria", url: `${HOST}${e.slug}.${parts.join(".")}`, scope: { scheme: "numeric", from: [...parts], to: [...parts] }, key };
}
