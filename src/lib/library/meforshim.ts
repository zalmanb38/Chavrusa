// Meforshim organised by Mefaresh: one group per commentator, in categories relevant to the Sefer.
// Pure and stable: it only groups and orders the entries it is given. Every entry stays reachable (nothing is dropped or merged
// across commentators), and a Mefaresh appears in exactly one category.
//
// Identities come from content/library/meforshim.json, shared with the private matchmaking preferences.

import { commentatorOf, commentaryRank, type CommentaryOrderTable } from "./commentaryorder";

export type MefareshTier = "rishonim" | "acharonim" | "contemporary" | "studyAid" | "other";
export type SectionKey = "primary" | "rishonim" | "acharonim" | "noseiKeilim" | "contemporary" | "other" | "studyAid";

export interface MefareshRecord {
  en: string;
  he: string;
  tier: MefareshTier;
  /** Shared author identity when several separate works are by one person (Chidushei Halachot and Chidushei Agadot: maharsha). */
  person?: string;
  /** Commentator names as they appear in catalogue titles. */
  names: string[];
}

export interface MeforshimRegistry {
  meforshim: Record<string, MefareshRecord>;
  primary: { categories: Record<string, string[]>; collections: Record<string, string[]>; works: Record<string, string[]> };
}

/** Display order of the categories. Primary first, study aids last and separate from the Meforshim themselves. */
export const SECTION_ORDER: readonly SectionKey[] = ["primary", "rishonim", "noseiKeilim", "acharonim", "contemporary", "other", "studyAid"];

export interface MefareshGroup<T> {
  id: string;
  en: string;
  he: string;
  entries: T[];
}

export interface MefareshSection<T> {
  key: SectionKey;
  groups: MefareshGroup<T>[];
}

export interface WorkRef {
  id: string;
  category: string;
  collection: string | null;
}

const nameKey = (s: string): string => s.toLowerCase().replace(/[’'`]/g, "").replace(/\s+/g, " ").trim();
const slugOf = (s: string): string => nameKey(s).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Works whose commentators are Nosei Keilim: commentaries on a code (Mishneh Torah, Shulchan Aruch and the Codes). */
export function isCodeWork(work: WorkRef): boolean {
  return work.category === "Rambam" || work.collection === "Codes";
}

export function primaryIdsFor(work: WorkRef, reg: MeforshimRegistry): string[] {
  const p = reg.primary;
  return p.works[work.id] ?? (work.collection ? p.collections[work.collection] : undefined) ?? p.categories[work.category] ?? [];
}

export function buildNameIndex(reg: MeforshimRegistry): Map<string, string> {
  const byName = new Map<string, string>();
  for (const [id, r] of Object.entries(reg.meforshim)) for (const n of r.names) byName.set(nameKey(n), id);
  return byName;
}

/** Group commentary entries by Mefaresh. An unregistered commentator still gets its own group (category "other"), never dropped. */
export function groupMeforshim<T>(
  entries: readonly T[],
  titleOf: (e: T) => string,
  work: WorkRef,
  reg: MeforshimRegistry,
  order: CommentaryOrderTable,
  index: Map<string, string> = buildNameIndex(reg),
): MefareshSection<T>[] {
  const primary = primaryIdsFor(work, reg);
  const groups = new Map<string, MefareshGroup<T> & { tier: MefareshTier; rank: number; first: number }>();
  entries.forEach((e, i) => {
    const title = titleOf(e);
    const name = commentatorOf(title);
    const id = index.get(nameKey(name)) ?? slugOf(name);
    let g = groups.get(id);
    if (!g) {
      const rec = reg.meforshim[id];
      g = { id, en: rec?.en ?? name, he: rec?.he ?? "", tier: rec?.tier ?? "other", rank: commentaryRank(title, work.category, order), first: i, entries: [] };
      groups.set(id, g);
    }
    g.entries.push(e);
  });
  const code = isCodeWork(work);
  const sectionOf = (g: { id: string; tier: MefareshTier }): SectionKey =>
    primary.includes(g.id) ? "primary" : g.tier === "acharonim" && code ? "noseiKeilim" : g.tier;
  const bySection = new Map<SectionKey, MefareshGroup<T>[]>();
  const sorted = [...groups.values()].sort((a, b) => a.rank - b.rank || a.first - b.first);
  for (const g of sorted) {
    const k = sectionOf(g);
    const list = bySection.get(k) ?? [];
    list.push({ id: g.id, en: g.en, he: g.he, entries: g.entries });
    bySection.set(k, list);
  }
  const prim = bySection.get("primary");
  if (prim) prim.sort((a, b) => primary.indexOf(a.id) - primary.indexOf(b.id));
  return SECTION_ORDER.filter((k) => bySection.has(k)).map((k) => ({ key: k, groups: bySection.get(k)! }));
}

/** Approved wording (Zalman, 25 Dec 2026). French and Spanish are not yet approved, so they show the English until they are. */
export const SECTION_LABELS: Record<SectionKey, { en: string; he: string }> = {
  primary: { en: "Primary Meforshim", he: "מפרשים עיקריים" },
  rishonim: { en: "Rishonim", he: "ראשונים" },
  acharonim: { en: "Acharonim", he: "אחרונים" },
  noseiKeilim: { en: "Nosei Keilim", he: "נושאי כלים" },
  contemporary: { en: "Contemporary Meforshim", he: "מפרשים בני זמננו" },
  other: { en: "Other Meforshim", he: "מפרשים נוספים" },
  studyAid: { en: "Study Aids", he: "עזרי לימוד" },
};

/** Controls. Shown in the mockup (search, all); "none" is new and awaits approval. fr/es use English until approved. */
export const CONTROL_LABELS = {
  en: { search: "Find a Mefaresh", all: "All", none: "No matching Mefaresh" },
  he: { search: "חיפוש מפרש", all: "הכול", none: "לא נמצא מפרש מתאים" },
} as const;

export const labelLocale = (locale: string): "en" | "he" => (locale === "he" ? "he" : "en");
