// Browsing every approved learning resource, one card per resource however many works it is associated with.
// Pure functions over the projection; the page only renders. Standalone resources (no work association) are shown as
// themselves: no association is ever invented for them.

import { matchesFormat, sortSubjects, type FormatFilter } from "./view";
import type { Association, Projection, Resource } from "./types";

export type BrowseScope = "all" | "standalone";

export function parseBrowseScope(v: string | undefined): BrowseScope {
  return v === "standalone" ? "standalone" : "all";
}

/** Every resource in the approved projection, each once, in editorial order, narrowed by scope and format. */
export function browseResources(p: Projection, format: FormatFilter, scope: BrowseScope): Resource[] {
  const seen = new Set<string>();
  const out: Resource[] = [];
  for (const r of [...p.resources].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    if (scope === "standalone" && r.associations.length > 0) continue;
    if (!matchesFormat(r.format, format)) continue;
    out.push(r);
  }
  return out;
}

export function browseCounts(p: Projection, scope: BrowseScope): Record<FormatFilter, number> {
  return {
    all: browseResources(p, "all", scope).length,
    text: browseResources(p, "text", scope).length,
    audio: browseResources(p, "audio", scope).length,
    video: browseResources(p, "video", scope).length,
  };
}

/** The reference label to show on a browse card: only when exactly one association gives it, never a guess among several. */
export function browseAssociation(r: Resource): Association {
  const only = r.associations.length === 1 ? r.associations[0] : null;
  return only ?? { workId: r.associations[0]?.workId ?? "", relationship: "work_landing" };
}

/** Subject of a resource: the category of its earliest associated work in catalogue order; null for general (standalone) resources. */
export function resourceSubject(p: Projection, r: Resource): string | null {
  const byId = new Map(p.works.map((w) => [w.id, w]));
  const works = r.associations.map((a) => byId.get(a.workId)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  if (works.length === 0) return null;
  return works.reduce((a, b) => (b.order < a.order ? b : a)).category;
}

/** Subjects in catalogue order, then General (null) last. */
export function subjectOrder(p: Projection): (string | null)[] {
  const cats = sortSubjects([...new Set([...p.works].sort((a, b) => a.order - b.order).map((w) => w.category))]);
  return [...cats, null];
}

/** Resources ordered subject by subject, then by canonical work order, then editorial order. Each resource appears once. */
export function sortBySubject(p: Projection, list: Resource[]): { subject: string | null; resource: Resource }[] {
  const byId = new Map(p.works.map((w) => [w.id, w]));
  const rank = new Map(subjectOrder(p).map((s, i) => [s, i]));
  const key = (r: Resource) => {
    const ords = r.associations.map((a) => byId.get(a.workId)?.order).filter((o): o is number => o !== undefined);
    return ords.length ? Math.min(...ords) : Infinity;
  };
  return list
    .map((resource) => ({ subject: resourceSubject(p, resource), resource }))
    .sort((a, b) => (rank.get(a.subject) ?? 99) - (rank.get(b.subject) ?? 99) || key(a.resource) - key(b.resource) || a.resource.order - b.resource.order || a.resource.id.localeCompare(b.resource.id));
}
