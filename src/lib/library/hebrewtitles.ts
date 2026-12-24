// Approved Hebrew resource titles, kept beside the catalogue (hebrew-titles.json) so no id, address, original title, binding,
// edition, language or count changes. An entry applies only at the exact address that was reviewed; anything malformed, empty,
// without Hebrew letters or absurdly long is ignored and the original title stays the fallback.

import type { Projection } from "./types";

export interface HebrewTitlesFile {
  schema: "chavrusa-library-hebrew-titles-1";
  titles: Record<string, { url: string; he: string }>;
}

const HEBREW_LETTER = /[\u05d0-\u05ea]/;

export function validHebrewTitle(he: unknown): he is string {
  return typeof he === "string" && he.trim() === he && he.length > 0 && he.length <= 200 && HEBREW_LETTER.test(he);
}

/** Returns the projection with Hebrew titles filled in. Pure; resources not named keep no Hebrew title. */
export function applyHebrewTitles(p: Projection, file: unknown): Projection {
  const f = file as HebrewTitlesFile | null;
  if (!f || f.schema !== "chavrusa-library-hebrew-titles-1" || !f.titles || typeof f.titles !== "object") return p;
  return {
    ...p,
    resources: p.resources.map((r) => {
      const e = Object.hasOwn(f.titles, r.id) ? f.titles[r.id] : undefined;
      return e && e.url === r.url && validHebrewTitle(e.he) ? { ...r, hebrewTitle: e.he } : r;
    }),
  };
}
