// Relevance, computed against the learner's request at query time.
//
//   exact     reviewed scope is the requested reference, nothing wider
//   partial   reviewed scope covers it as part of something larger (a range
//             or chapter that verifiably includes it)
//   related   same work, different or broader scope (series, landing, other
//             reference)
//   discovery catalogue or index pages
//
// Nothing is ever promoted to exact. Unknown coverage is never exact.

import type {
  Association,
  ReferenceRequest,
  Relationship,
  Relevance,
  Resource,
  ResourceScope,
} from "./types";

/** Relationships that can ever speak for a specific reference. */
const REFERENCE_SPECIFIC: ReadonlySet<Relationship> = new Set([
  "text_reference",
  "lesson_on_reference",
  "text_selection",
]);

const DISCOVERY: ReadonlySet<Relationship> = new Set([
  "discovery",
  "secondary_index",
  "provider_index",
  "bibliographic_record",
  "named_work_index",
  "collection_only",
]);

// A bavli position as a sortable number: daf*2 + amud (a = 0, b = 1).
function bavliSpan(
  from: { daf: number; amud: "a" | "b" | null },
  to: { daf: number; amud: "a" | "b" | null },
): [number, number] {
  const lo = from.daf * 2 + (from.amud === "b" ? 1 : 0);
  const hi = to.daf * 2 + (to.amud === "b" ? 1 : 0);
  return [lo, hi];
}

function compareParts(a: number[], b: number[]): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** How a reviewed scope sits against the request: exact, partial or none. */
export function scopeRelevance(
  scope: ResourceScope | undefined,
  request: ReferenceRequest,
): "exact" | "partial" | null {
  if (!scope || scope.scheme === "unparsed") return null;

  if (scope.scheme === "bavli" && request.scheme === "bavli") {
    // A daf lesson whose amud is not fixed has no verified overlap with a
    // requested amud (it may be a full-daf lesson, or only one side). It is
    // never partial or exact; it stays Related, with its scope label shown.
    if (scope.from.amud === null || scope.to.amud === null) return null;
    const [lo, hi] = bavliSpan(scope.from, scope.to);
    const want = request.daf * 2 + (request.amud === "b" ? 1 : 0);
    if (want < lo || want > hi) return null;
    // Exactly the one amud asked for, and the amud is fixed in the review.
    if (lo === hi && scope.from.amud !== null) return "exact";
    // Wider than the request, or the amud is not fixed: never exact.
    return "partial";
  }

  if (scope.scheme === "numeric" && request.scheme === "numeric") {
    // Numbers only compare inside the same section (Likutei Amarim 1:1 is not
    // Shaar Hayichud 1:1). A mismatch is simply not a match.
    if ((scope.section ?? null) !== (request.section ?? null)) return null;
    // A daily portion is its own identity, not a verse or paragraph. A
    // portion-level resource is Partial for its chapter and Exact only for the
    // same chapter and portion; it never answers a different portion.
    if (scope.portion !== undefined) {
      const sameChapter =
        scope.from.length === request.parts.length && compareParts(scope.from, request.parts) === 0;
      if (!sameChapter) return null;
      if (request.portion === undefined) return "partial";
      return request.portion === scope.portion ? "exact" : null;
    }
    if (request.portion !== undefined) {
      // Chapter-level resource asked for a portion: covers it as part of more.
      return compareParts(scope.from, request.parts) <= 0 && compareParts(scope.to, request.parts) >= 0 ? "partial" : null;
    }
    // A chapter-level scope covers a verse inside it, as a part of the whole.
    const head = request.parts.slice(0, scope.from.length);
    if (
      scope.from.length < request.parts.length &&
      compareParts(scope.from, head) <= 0 &&
      compareParts(scope.to, head) >= 0
    ) {
      return "partial";
    }
    const inside =
      compareParts(scope.from, request.parts) <= 0 &&
      compareParts(scope.to, request.parts) >= 0;
    if (!inside) {
      // The request may itself be wider than the scope (a chapter asked for,
      // one verse reviewed): the resource covers only part of it.
      const reqIsPrefix =
        request.parts.length < scope.from.length &&
        scope.from.slice(0, request.parts.length).every((v, i) => v === request.parts[i]);
      return reqIsPrefix ? "partial" : null;
    }
    const same =
      compareParts(scope.from, scope.to) === 0 &&
      scope.from.length === request.parts.length;
    return same ? "exact" : "partial";
  }

  return null;
}

/**
 * How a scope sits against the request, with direction kept: "same" (exactly the request), "wider"
 * (covers the whole request and more, e.g. a commentary on an entire chapter for a verse), "narrower"
 * (covers only a part inside the request, e.g. a commentary on one verse for a chapter) or null.
 */
export type ScopeRelation = "same" | "wider" | "narrower";
export function scopeRelation(scope: ResourceScope | undefined, request: ReferenceRequest): ScopeRelation | null {
  const rel = scopeRelevance(scope, request);
  if (!rel) return null;
  if (rel === "exact") return "same";
  if (!scope || scope.scheme === "unparsed") return null;
  if (scope.scheme === "bavli") return "wider";
  if (scope.scheme === "numeric" && request.scheme === "numeric") {
    if (scope.portion !== undefined) return request.portion === undefined ? "narrower" : "same";
    if (request.portion !== undefined) return "wider";
    const n = scope.from.length, m = request.parts.length;
    if (n < m) return "wider";
    if (n > m) return "narrower";
    return "wider";
  }
  return null;
}

/** Relevance of one association to the request (association must be for the work). */
export function associationRelevance(
  assoc: Association,
  request: ReferenceRequest,
): Relevance | null {
  if (assoc.workId !== request.workId) return null;
  if (DISCOVERY.has(assoc.relationship)) return "discovery";
  if (REFERENCE_SPECIFIC.has(assoc.relationship)) {
    const hit = scopeRelevance(assoc.scope, request);
    if (hit) return hit;
  }
  return "related";
}

export interface Classified {
  resource: Resource;
  relevance: Relevance;
  /** The association that earned the relevance (best one). */
  association: Association;
}

const TIER: Record<Relevance, number> = { exact: 0, partial: 1, related: 2, discovery: 3 };

/** Classify every resource that touches the request's work. */
export function classifyResources(
  resources: readonly Resource[],
  request: ReferenceRequest,
): Classified[] {
  const out: Classified[] = [];
  for (const resource of resources) {
    let best: Classified | null = null;
    for (const assoc of resource.associations) {
      const relevance = associationRelevance(assoc, request);
      if (!relevance) continue;
      if (!best || TIER[relevance] < TIER[best.relevance]) {
        best = { resource, relevance, association: assoc };
      }
    }
    if (best) out.push(best);
  }
  return out;
}
