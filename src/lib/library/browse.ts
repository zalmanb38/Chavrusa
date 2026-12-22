// Browsing every approved learning resource, one card per resource however many works it is associated with.
// Pure functions over the projection; the page only renders. Standalone resources (no work association) are shown as
// themselves: no association is ever invented for them.

import { matchesFormat, sortSubjects, type FormatFilter } from "./view";
import type { Association, Projection, Resource } from "./types";

/** Read / Listen / Watch, plus "other": catalogue and mixed records, which no single format describes truthfully. Media series (audio and video) are found under Listen and Watch. */
export type BrowseFormat = FormatFilter | "other";

export function parseBrowseFormat(v: string | undefined): BrowseFormat {
  return v === "other" ? "other" : v === "text" || v === "audio" || v === "video" ? v : "all";
}

function matchesBrowseFormat(format: Resource["format"], filter: BrowseFormat): boolean {
  if (filter === "other") return format === "mixed" || format === "catalogue";
  return matchesFormat(format, filter);
}

/** One page of a list: 1-based page number, clamped into range; null page values mean the first page. */
export function paginate<T>(items: readonly T[], page: number, size: number): { items: T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (p - 1) * size;
  const slice = items.slice(start, start + size);
  return { items: slice, page: p, pages, from: items.length === 0 ? 0 : start + 1, to: start + slice.length };
}

export type BrowseScope = "all" | "standalone";

export function parseBrowseScope(v: string | undefined): BrowseScope {
  return v === "standalone" ? "standalone" : "all";
}

// Per-projection index, built once and reused. Keyed by the projection object itself (a WeakMap, so it is released with
// it). The loaded library is a singleton that is not mutated; as a guard, an index is rebuilt if the works or resources
// array is replaced or changes length (adding or removing entries). Editing a field of an entry in place is unsupported.
type BrowseIndex = {
  /** Resources deduplicated by id (first in editorial order wins) and in editorial order; never handed out directly. */
  works: Projection["works"];
  resources: Projection["resources"];
  workCount: number;
  resourceCount: number;
  ordered: readonly Resource[];
  byWorkId: Map<string, Projection["works"][number]>;
  subjects: readonly (string | null)[];
  rank: Map<string | null, number>;
};
const indexes = new WeakMap<Projection, BrowseIndex>();

function indexOf(p: Projection): BrowseIndex {
  const hit = indexes.get(p);
  if (hit && hit.works === p.works && hit.resources === p.resources && hit.workCount === p.works.length && hit.resourceCount === p.resources.length) return hit;
  const seen = new Set<string>();
  const ordered: Resource[] = [];
  for (const r of [...p.resources].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    ordered.push(r);
  }
  const cats = sortSubjects([...new Set([...p.works].sort((a, b) => a.order - b.order).map((w) => w.category))]);
  const subjects = [...cats, null];
  const built: BrowseIndex = {
    works: p.works,
    resources: p.resources,
    workCount: p.works.length,
    resourceCount: p.resources.length,
    ordered,
    byWorkId: new Map(p.works.map((w) => [w.id, w])),
    subjects,
    rank: new Map(subjects.map((s, i) => [s, i])),
  };
  indexes.set(p, built);
  return built;
}

/** Every resource in the approved projection, each once, in editorial order, narrowed by scope and format. */
export function browseResources(p: Projection, format: BrowseFormat, scope: BrowseScope): Resource[] {
  return indexOf(p).ordered.filter((r) => !(scope === "standalone" && r.associations.length > 0) && matchesBrowseFormat(r.format, format));
}

export function browseCounts(p: Projection, scope: BrowseScope): Record<BrowseFormat, number> {
  const counts: Record<BrowseFormat, number> = { other: 0, all: 0, text: 0, audio: 0, video: 0 };
  for (const r of indexOf(p).ordered) {
    if (scope === "standalone" && r.associations.length > 0) continue;
    counts.all++;
    if (matchesBrowseFormat(r.format, "other")) counts.other++;
    if (matchesBrowseFormat(r.format, "text")) counts.text++;
    if (matchesBrowseFormat(r.format, "audio")) counts.audio++;
    if (matchesBrowseFormat(r.format, "video")) counts.video++;
  }
  return counts;
}

/** The reference label to show on a browse card: only when exactly one association gives it, never a guess among several. */
export function browseAssociation(r: Resource): Association {
  const only = r.associations.length === 1 ? r.associations[0] : null;
  return only ?? { workId: r.associations[0]?.workId ?? "", relationship: "work_landing" };
}

/** Subject of a resource: the category of its earliest associated work in catalogue order; null for general (standalone) resources. */
export function resourceSubject(p: Projection, r: Resource): string | null {
  const byId = indexOf(p).byWorkId;
  const works = r.associations.map((a) => byId.get(a.workId)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  if (works.length === 0) return null;
  return works.reduce((a, b) => (b.order < a.order ? b : a)).category;
}

/** Subjects in catalogue order, then General (null) last. */
export function subjectOrder(p: Projection): (string | null)[] {
  return [...indexOf(p).subjects];
}

/** Resources ordered subject by subject, then by canonical work order, then editorial order. Each resource appears once. */
export function sortBySubject(p: Projection, list: Resource[]): { subject: string | null; resource: Resource }[] {
  const { byWorkId: byId, rank } = indexOf(p);
  const key = (r: Resource) => {
    const ords = r.associations.map((a) => byId.get(a.workId)?.order).filter((o): o is number => o !== undefined);
    return ords.length ? Math.min(...ords) : Infinity;
  };
  // Subject rank and work-order key are computed once per resource, not once per comparison.
  return list
    .map((resource) => {
      const subject = resourceSubject(p, resource);
      return { subject, resource, r: rank.get(subject) ?? 99, k: key(resource) };
    })
    .sort((a, b) => a.r - b.r || a.k - b.k || a.resource.order - b.resource.order || a.resource.id.localeCompare(b.resource.id))
    .map(({ subject, resource }) => ({ subject, resource }));
}
