// Sectioned works: the reference box offers the parts a verified structure names, and an already-stored numbered resource can be
// placed in its part. Both are merged in memory after validation; the catalogue, its bindings and its counts never change.

import type { Projection } from "./types";

export interface SectionScopes {
  schema: "chavrusa-library-section-scopes-1";
  scopes: Record<string, { url: string; workId: string; section: string; evidence: string }>;
}

export function applySections(p: Projection, structures: unknown, file: unknown, chabad?: unknown): Projection {
  const scopes = (file as SectionScopes | null)?.schema === "chavrusa-library-section-scopes-1" ? (file as SectionScopes).scopes : {};
  type Table = { works?: Record<string, { kind?: string; sections?: Record<string, unknown> }> } | undefined;
  const tables = [structures as Table, chabad as Table].map((t) => t?.works ?? {});
  const partsOf = (workId: string) => {
    const names = tables.flatMap((t) => (Object.hasOwn(t, workId) && t[workId].kind === "sections" ? Object.keys(t[workId].sections ?? {}) : []));
    return names.length ? [...new Set(names)] : null;
  };
  return {
    ...p,
    works: p.works.map((w) => {
      const parts = partsOf(w.id);
      // Parts the catalogue already names come first and are never dropped.
      return parts ? { ...w, sections: [...new Set([...(w.sections ?? []), ...parts])] } : w;
    }),
    resources: p.resources.map((r) => {
      const s = Object.hasOwn(scopes, r.id) ? scopes[r.id] : undefined;
      if (!s || s.url !== r.url || !partsOf(s.workId)?.includes(s.section)) return r;
      return { ...r, associations: r.associations.map((a) => (a.workId === s.workId && a.scope && a.scope.scheme === "numeric" && !a.scope.section ? { ...a, scope: { ...a.scope, section: s.section } } : a)) };
    }),
  };
}
