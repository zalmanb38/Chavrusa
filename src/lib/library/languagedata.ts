// Verified learning languages, kept beside the catalogue (languages.json) so no destination, binding or count changes.
//
// Merging the code does NOT publish anything: the sidecar holds reviewable batches, and a batch shows only when
// language-approvals.json names it together with the digest of exactly the records that were accepted. A batch that is not
// named, or was edited after approval, is ignored whole. A rejected resource id is ignored in every batch. An entry applies
// only while the resource is still shown (withdrawn resources never reach this step) at the exact address that was checked.

import type { Projection } from "./types";
import { stableHash } from "./validate";

/** `partial` lists translations that cover only part of the text. They are shown apart and never filtered or counted. */
type Entry = [url: string, codes: string[], partial?: string[]];

export interface LanguagesFile {
  schema: "chavrusa-library-languages-2";
  batches: Record<string, Record<string, Entry>>;
}

export interface LanguageApprovals {
  schema: "chavrusa-library-language-approvals-1";
  approved: { batch: string; digest: string; approvedBy: string; approvedOn: string }[];
  rejected: string[];
}

export function batchDigest(records: Record<string, Entry>): string {
  return stableHash(records);
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** The records that may show: those of approved, unaltered batches, less rejected ids. Anything malformed means none. */
export function approvedLanguages(file: unknown, approvals: unknown): Map<string, Entry> {
  const out = new Map<string, Entry>();
  const f = file as LanguagesFile | null;
  const a = approvals as LanguageApprovals | null;
  if (!f || f.schema !== "chavrusa-library-languages-2" || !f.batches || typeof f.batches !== "object") return out;
  if (!a || a.schema !== "chavrusa-library-language-approvals-1" || !Array.isArray(a.approved) || !Array.isArray(a.rejected)) return out;
  const rejected = new Set(a.rejected);
  const conflicting = new Set<string>();
  for (const x of a.approved) {
    if (!x || !isText(x.batch) || !isText(x.approvedBy) || !isText(x.approvedOn) || !Object.hasOwn(f.batches, x.batch)) continue;
    const records = f.batches[x.batch];
    if (batchDigest(records) !== x.digest) continue;
    for (const [id, entry] of Object.entries(records)) {
      if (rejected.has(id)) continue;
      const seen = out.get(id);
      if (seen && JSON.stringify(seen) !== JSON.stringify(entry)) conflicting.add(id);
      out.set(id, entry);
    }
  }
  for (const id of conflicting) out.delete(id);
  return out;
}

/** Returns the projection with approved languages filled in. Pure. A resource that already states a language keeps it. */
export function applyLanguages(p: Projection, file: unknown, approvals: unknown): Projection {
  const records = approvedLanguages(file, approvals);
  if (records.size === 0) return p;
  return {
    ...p,
    resources: p.resources.map((r) => {
      if (r.language || r.languages?.length) return r;
      const entry = records.get(r.id);
      if (!Array.isArray(entry) || entry[0] !== r.url) return r;
      const codes = entry[1];
      if (!Array.isArray(codes) || codes.length === 0 || codes.length > 5 || !codes.every((c) => /^[a-z]{2}$/.test(c))) return r;
      const partial = entry[2];
      const extra = Array.isArray(partial) && partial.length > 0 && partial.length <= 5 && partial.every((c) => /^[a-z]{2}$/.test(c) && !codes.includes(c)) ? { partialLanguages: [...partial] } : {};
      return codes.length === 1 ? { ...r, ...extra, language: codes[0] } : { ...r, ...extra, languages: [...codes] };
    }),
  };
}

/** Targumim are Aramaic, though Sefaria tags their Hebrew-script source "he". For the listed resources, at the reviewed address, an approved "he" becomes "arc"; every other language is kept. */
export function applyAramaic(p: Projection, file: unknown): Projection {
  const f = file as { schema?: string; resources?: Record<string, string> } | null;
  if (!f || f.schema !== "chavrusa-library-aramaic-1" || !f.resources || typeof f.resources !== "object") return p;
  const swap = (c: string) => (c === "he" ? "arc" : c);
  return {
    ...p,
    resources: p.resources.map((r) => {
      if (f.resources![r.id] !== r.url) return r;
      if (r.language === "he") return { ...r, language: "arc" };
      if (r.languages?.includes("he")) return { ...r, languages: r.languages.map(swap) };
      return r;
    }),
  };
}
