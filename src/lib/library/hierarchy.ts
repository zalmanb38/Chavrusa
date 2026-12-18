// Navigation for large sectioned works (Mishneh Torah: Sefer, Hilchos, Perek). Pure and free of React so the rule can be
// tested on the whole catalogue: a stored resource is filed under a Hilchos only when its own address names that Hilchos'
// Sefaria slug (an exact, boundary-checked match). Nothing is removed or guessed: whatever matches no Hilchos stays in the
// work's own list, and every resource is in exactly one bucket.

import type { SectionStructure, StructureEntry } from "./referencelinks";

export interface SectionSlugs {
  /** Section key (as the reference box and `?sec=` use it) and its Sefaria slug, longest slug first. */
  list: { key: string; slug: string; chapters: number }[];
}

/** The Hilchos of a sectioned work, with their Sefaria slugs; null when the work has no sectioned structure. */
export function sectionSlugs(entry: StructureEntry | undefined): SectionSlugs | null {
  if (!entry || entry.kind !== "sections") return null;
  const list = Object.entries(entry.sections as Record<string, SectionStructure>)
    .map(([key, s]) => ({ key, slug: s.slug, chapters: s.chapters.length }))
    .sort((a, b) => b.slug.length - a.slug.length);
  return list.length ? { list } : null;
}

const decode = (u: string): string => {
  try {
    return decodeURIComponent(u);
  } catch {
    return u;
  }
};

/** The Hilchos a resource address names, or null. The slug must end at a boundary, so "Blessings" never matches "Blessings_and_more". */
export function sectionOfUrl(url: string, slugs: SectionSlugs): string | null {
  const u = decode(url);
  for (const s of slugs.list) {
    const at = u.indexOf(s.slug);
    if (at < 0) continue;
    const next = u.charAt(at + s.slug.length);
    if (next === "" || !/[A-Za-z0-9_'’-]/.test(next)) return s.key;
  }
  return null;
}

/** Items by Hilchos (an item that names none goes to `rest`); order inside each bucket is the input order. */
export function bucketBySection<T>(items: readonly T[], urlOf: (i: T) => string, slugs: SectionSlugs): { bySection: Map<string, T[]>; rest: T[] } {
  const bySection = new Map<string, T[]>();
  const rest: T[] = [];
  for (const i of items) {
    const k = sectionOfUrl(urlOf(i), slugs);
    if (k === null) rest.push(i);
    else bySection.set(k, [...(bySection.get(k) ?? []), i]);
  }
  return { bySection, rest };
}

/** A bounded page of a long list: the first `size * pages` items and how many remain. */
export function bounded<T>(items: readonly T[], size: number, pages: number): { shown: T[]; remaining: number } {
  const n = Math.max(1, Math.floor(pages) || 1) * size;
  return { shown: items.slice(0, n), remaining: Math.max(0, items.length - n) };
}
