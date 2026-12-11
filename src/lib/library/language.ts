// Language facets.
//
// Named languages are offered only when at least one eligible resource has a
// verified language. Hints, titles, provider sites and Hebrew titles never
// count. Resources with no verified language stay reachable under "All
// languages" (no filter) and are never matched by a named selection.

import type { Resource } from "./types";

export interface LanguageFacet {
  code: string;
  count: number;
}

/** Verified languages present, most resources first, then code order. */
/** Verified languages of one resource: the scoped set when present, else the single code. */
export function languagesOf(r: Resource): string[] {
  return r.languages && r.languages.length > 0 ? r.languages : r.language ? [r.language] : [];
}

export function languageFacets(resources: readonly Resource[]): LanguageFacet[] {
  const counts = new Map<string, number>();
  for (const r of resources) {
    for (const code of languagesOf(r)) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export function hasUnknownLanguage(resources: readonly Resource[]): boolean {
  return resources.some((r) => languagesOf(r).length === 0);
}

/** OR within the language facet; an empty selection means All languages. */
export function filterByLanguage<T extends { resource: Resource }>(
  items: readonly T[],
  selected: readonly string[],
): T[] {
  if (selected.length === 0) return [...items];
  return items.filter((i) => languagesOf(i.resource).some((c) => selected.includes(c)));
}
