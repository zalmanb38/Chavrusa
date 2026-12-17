// Chabad.org direct links for a whole chapter (Perek) or Siman, from a table of verified leaf ids.
//
// Chabad.org is the preferred provider, so these sit beside (and before) the Sefaria Direct link. The table holds only leaf ids that
// Chabad.org's own book navigation lists; no address is guessed. Granularity is the chapter or Siman ONLY: no Possuk, Mishnah or Se'if
// destination is verified on Chabad.org, so a finer request never gets one. Like every derived link it is never stored, counted or saved.

import type { ReferenceRequest, Resource } from "./types";
import type { DerivedLink } from "./referencelinks";

export interface ChabadTable {
  schema: "chavrusa-library-chabad-1";
  provider: "Chabad.org";
  works: Record<string, { kind: "chapter"; ids: number[] }>;
}

export const CHABAD_PROVIDER = "Chabad.org" as const;
const BASE = "https://www.chabad.org/torah-texts/";

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** One malformed entry refuses the whole table. */
export function validChabadTable(t: unknown): t is ChabadTable {
  const x = t as ChabadTable | null;
  if (!x || x.schema !== "chavrusa-library-chabad-1" || x.provider !== CHABAD_PROVIDER || !x.works || typeof x.works !== "object") return false;
  return Object.entries(x.works).every(
    ([work, e]) => /^W\d{4}$/.test(work) && e?.kind === "chapter" && Array.isArray(e.ids) && e.ids.length > 0 && e.ids.every(isId) && new Set(e.ids).size === e.ids.length,
  );
}

/** The link for exactly the requested chapter or Siman, or null. A withdrawn address is never rebuilt. */
export function deriveChabadLink(workId: string, request: ReferenceRequest, table: unknown, withdrawn: readonly Resource[] = []): DerivedLink | null {
  if (!validChabadTable(table) || request.workId !== workId || request.scheme !== "numeric") return null;
  if (request.parts.length !== 1 || request.section || request.portion !== undefined) return null;
  const n = request.parts[0];
  if (!Object.hasOwn(table.works, workId) || !Number.isInteger(n) || n < 1 || n > table.works[workId].ids.length) return null;
  const url = `${BASE}${table.works[workId].ids[n - 1]}`;
  // Chabad.org serves one leaf under more than one address (/torah-texts/<id> and /aid/<id>/), and another edition may hold the same
  // place: a withdrawn Chabad.org resource for this leaf, or for exactly this place of this work, is never rebuilt.
  const leaf = new RegExp(`/(?:torah-texts|aid)/${table.works[workId].ids[n - 1]}(?:[/?#]|$)`);
  const place = JSON.stringify({ scheme: "numeric", from: [n], to: [n] });
  const gone = withdrawn.some(
    (r) => r.provider === CHABAD_PROVIDER && (leaf.test(r.url) || r.associations.some((a) => a.workId === workId && a.scope && JSON.stringify(a.scope) === place)),
  );
  if (gone) return null;
  return { provider: CHABAD_PROVIDER, url, scope: { scheme: "numeric", from: [n], to: [n] }, key: String(n) };
}
