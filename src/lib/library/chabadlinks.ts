// Chabad.org direct links for a whole chapter (Perek), Siman or Bavli amud, from a table of verified leaf ids.
//
// Chabad.org is the preferred provider, so these sit beside (and before) the Sefaria Direct link. The table holds only leaf ids that
// Chabad.org's own book navigation lists; no address is guessed. Granularity is the chapter, Siman or whole amud ONLY: no Possuk, Mishnah or Se'if
// destination is verified on Chabad.org, so a finer request never gets one. Like every derived link it is never stored, counted or saved.

import type { ReferenceRequest, Resource } from "./types";
import type { DerivedLink } from "./referencelinks";

export interface ChabadTable {
  schema: "chavrusa-library-chabad-1";
  provider: "Chabad.org";
  works: Record<string, { kind: "chapter"; ids: number[] } | { kind: "amud"; ids: Record<string, number> } | { kind: "sections"; sections: Record<string, number[]> }>;
}

export const CHABAD_PROVIDER = "Chabad.org" as const;
const BASE = "https://www.chabad.org/torah-texts/";

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

function validEntry(e: unknown): boolean {
  const x = e as { kind?: unknown; ids?: unknown; sections?: unknown } | null;
  if (x?.kind === "sections") {
    const parts = x.sections && typeof x.sections === "object" ? Object.values(x.sections as Record<string, unknown>) : [];
    const all = parts.flatMap((p) => (Array.isArray(p) && p.length > 0 ? p : [null]));
    return parts.length > 0 && all.every(isId) && new Set(all).size === all.length;
  }
  if (!x || !x.ids || typeof x.ids !== "object") return false;
  if (x.kind === "chapter" ? !Array.isArray(x.ids) : x.kind !== "amud" || Array.isArray(x.ids)) return false;
  if (x.kind === "amud" && !Object.keys(x.ids).every((k) => /^\d{1,3}[ab]$/.test(k))) return false;
  const ids = Object.values(x.ids as Record<string, unknown>);
  return ids.length > 0 && ids.every(isId) && new Set(ids).size === ids.length;
}

/** One malformed entry refuses the whole table. */
export function validChabadTable(t: unknown): t is ChabadTable {
  const x = t as ChabadTable | null;
  if (!x || x.schema !== "chavrusa-library-chabad-1" || x.provider !== CHABAD_PROVIDER || !x.works || typeof x.works !== "object") return false;
  return Object.entries(x.works).every(([work, e]) => /^W\d{4}$/.test(work) && validEntry(e));
}

/** The link for exactly the requested Perek, Siman or amud, or null. A withdrawn address is never rebuilt. */
export function deriveChabadLink(workId: string, request: ReferenceRequest, table: unknown, withdrawn: readonly Resource[] = []): DerivedLink | null {
  if (!validChabadTable(table) || request.workId !== workId || !Object.hasOwn(table.works, workId)) return null;
  const entry = table.works[workId];
  let id: number | undefined;
  let scope: DerivedLink["scope"];
  let key: string;
  if (entry.kind === "amud") {
    if (request.scheme !== "bavli") return null;
    key = `${request.daf}${request.amud}`;
    id = Object.hasOwn(entry.ids, key) ? entry.ids[key] : undefined;
    const at = { daf: request.daf, amud: request.amud };
    scope = { scheme: "bavli", from: at, to: at };
  } else {
    // A work numbered in sections needs the section named; any other work must not be given one.
    if (request.scheme !== "numeric" || request.parts.length !== 1 || request.portion !== undefined) return null;
    if ((entry.kind === "sections") !== Boolean(request.section)) return null;
    const n = request.parts[0];
    const list = entry.kind === "sections" ? (Object.hasOwn(entry.sections, request.section!) ? entry.sections[request.section!] : []) : entry.ids;
    id = Number.isInteger(n) && n >= 1 ? list[n - 1] : undefined;
    scope = { scheme: "numeric", from: [n], to: [n] };
    key = String(n);
  }
  if (!id) return null;
  const url = `${BASE}${id}`;
  // Chabad.org serves one leaf under more than one address (/torah-texts/<id> and /aid/<id>/), and another edition may hold the same
  // place: a withdrawn Chabad.org resource for this leaf, or for exactly this place of this work, is never rebuilt.
  const leaf = new RegExp(`/(?:torah-texts|aid)/${id}(?:[/?#]|$)`);
  const place = JSON.stringify(scope);
  const inSection = (s: { section?: string } | undefined) => !request.scheme || (request.scheme === "numeric" ? (s?.section ?? undefined) === request.section : true);
  const bare = (s: object) => { const { section: _s, portion: _p, ...rest } = s as { section?: string; portion?: number }; return JSON.stringify(rest); };
  const gone = withdrawn.some(
    (r) => r.url === url || (r.provider === CHABAD_PROVIDER && (leaf.test(r.url) || r.associations.some((x) => x.workId === workId && x.scope && inSection(x.scope as { section?: string }) && bare(x.scope) === place))),
  );
  return gone ? null : { provider: CHABAD_PROVIDER, url, scope, key };
}
