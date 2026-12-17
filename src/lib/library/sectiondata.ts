// Sectioned works: the reference box offers the parts a verified structure names, and an already-stored numbered resource can be
// placed in its part. Both are merged in memory after validation; the catalogue, its bindings and its counts never change.

import type { Projection } from "./types";

export interface SectionScopes {
  schema: "chavrusa-library-section-scopes-1";
  scopes: Record<string, { url: string; workId: string; section: string; evidence: string }>;
}

export function applySections(p: Projection, structures: unknown, file: unknown): Projection {
  const table = (structures as { works?: Record<string, { kind?: string; sections?: Record<string, unknown> }> })?.works ?? {};
  const scopes = (file as SectionScopes | null)?.schema === "chavrusa-library-section-scopes-1" ? (file as SectionScopes).scopes : {};
  const partsOf = (workId: string) => (Object.hasOwn(table, workId) && table[workId].kind === "sections" ? Object.keys(table[workId].sections ?? {}) : null);
  return {
    ...p,
    works: p.works.map((w) => (!w.sections?.length && partsOf(w.id) ? { ...w, sections: partsOf(w.id)! } : w)),
    resources: p.resources.map((r) => {
      const s = Object.hasOwn(scopes, r.id) ? scopes[r.id] : undefined;
      if (!s || s.url !== r.url || !partsOf(s.workId)?.includes(s.section)) return r;
      return { ...r, associations: r.associations.map((a) => (a.workId === s.workId && a.scope && a.scope.scheme === "numeric" && !a.scope.section ? { ...a, scope: { ...a.scope, section: s.section } } : a)) };
    }),
  };
}
