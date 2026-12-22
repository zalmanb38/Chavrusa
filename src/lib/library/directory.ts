// Torah Learning Websites & Apps directory: whole websites, apps, teachers, programs and organizations.
// Link-only. These are not catalogue records and not Sefarim, so they never count as either and never enter the catalogue or manifest.
// Every entry is an ordinary external resource unless the owner has confirmed a partnership in writing (relationship "partner" + confirmedBy).

export const DIRECTORY_KINDS = ["website", "app", "teacher", "program", "organization"] as const;
export type DirectoryKind = (typeof DIRECTORY_KINDS)[number];

export interface DirectoryEntry {
  id: string;
  kind: DirectoryKind;
  name: string;
  hebrew?: string;
  url: string;
  /** One short line on what the entry offers, per locale; English is the fallback. */
  desc?: Record<string, string>;
  /** Catalogue categories (subject names) the entry is shown under; empty means the central directory only. */
  subjects: string[];
  relationship: "external" | "partner";
  confirmedBy?: string;
  approved: boolean;
}

export function visibleDirectory(entries: readonly DirectoryEntry[]): DirectoryEntry[] {
  return entries.filter((e) => e.approved && /^https:\/\//.test(e.url) && (e.relationship !== "partner" || Boolean(e.confirmedBy)));
}

export function directoryForSubject(entries: readonly DirectoryEntry[], category: string): DirectoryEntry[] {
  return entries.filter((e) => e.subjects.includes(category));
}

/** Entries grouped by kind in the fixed kind order; empty kinds are left out. */
export function groupByKind(entries: readonly DirectoryEntry[]): { kind: DirectoryKind; entries: DirectoryEntry[] }[] {
  return DIRECTORY_KINDS.map((kind) => ({ kind, entries: entries.filter((e) => e.kind === kind) })).filter((g) => g.entries.length > 0);
}

/** Entries grouped by subject in first-seen subject order; an entry under several subjects appears under each, and one with none goes last under "general" (subject null). */
export function groupBySubject(entries: readonly DirectoryEntry[]): { subject: string | null; entries: DirectoryEntry[] }[] {
  const subjects: string[] = [];
  for (const e of entries) for (const s of e.subjects) if (!subjects.includes(s)) subjects.push(s);
  const out: { subject: string | null; entries: DirectoryEntry[] }[] = subjects.map((s) => ({ subject: s, entries: entries.filter((e) => e.subjects.includes(s)) }));
  const general = entries.filter((e) => e.subjects.length === 0);
  if (general.length > 0) out.push({ subject: null, entries: general });
  return out;
}
