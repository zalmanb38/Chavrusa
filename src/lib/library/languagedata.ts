// Verified learning languages, kept beside the catalogue (languages.json) so no destination, binding or count changes.
// An entry applies only while the resource still has the exact address that was checked; anything else stays "not stated".

import type { Projection } from "./types";

export interface LanguagesFile {
  schema: "chavrusa-library-languages-1";
  languages: Record<string, [url: string, codes: string[]]>;
}

/** Returns the projection with verified languages filled in. Pure. A resource that already states a language keeps it. */
export function applyLanguages(p: Projection, file: unknown): Projection {
  const f = file as LanguagesFile | null;
  if (!f || f.schema !== "chavrusa-library-languages-1" || !f.languages || typeof f.languages !== "object") return p;
  return {
    ...p,
    resources: p.resources.map((r) => {
      if (r.language || r.languages?.length || !Object.hasOwn(f.languages, r.id)) return r;
      const entry = f.languages[r.id];
      if (!Array.isArray(entry) || entry[0] !== r.url) return r;
      const codes = entry[1];
      if (!Array.isArray(codes) || codes.length === 0 || !codes.every((c) => /^[a-z]{2}$/.test(c))) return r;
      return codes.length === 1 ? { ...r, language: codes[0] } : { ...r, languages: [...codes] };
    }),
  };
}
