// Withdrawal: removing a previously approved resource from every output.
//
// Applied once, when the library is loaded, before the search index, the
// category counts, the work pages, the sitemap paths and the build output are
// derived. Nothing downstream can therefore show, count, link to or list a
// withdrawn resource. There is no stale fallback: a withdrawn ID stays removed
// until it is deliberately re-approved and released.

import type { Projection } from "./types";

export function applyWithdrawals(p: Projection, withdrawn: ReadonlySet<string>): Projection {
  if (withdrawn.size === 0) return p;
  const resources = p.resources.filter((r) => !withdrawn.has(r.id));
  // A work left with nothing to show disappears with its last resource,
  // unless another work still comments on it (then it must stay valid).
  const used = new Set(resources.flatMap((r) => r.associations.map((a) => a.workId)));
  const hadResources = new Set(p.resources.flatMap((r) => r.associations.map((a) => a.workId)));
  let works = p.works.filter((w) => used.has(w.id) || !hadResources.has(w.id));
  for (;;) {
    const keep = new Set(works.map((w) => w.id));
    // Works that remaining works or commentary links still point to must stay valid.
    const base = new Set([
      ...works.filter((w) => w.commentaryOn).map((w) => w.commentaryOn!.workId),
      ...works.filter((w) => w.parentWorkId).map((w) => w.parentWorkId!),
      ...resources.flatMap((r) => r.associations.flatMap((a) => (a.commentary ? [a.commentary.baseWorkId] : []))),
    ]);
    const dropped = p.works.filter((w) => !keep.has(w.id) && base.has(w.id));
    if (dropped.length === 0) break;
    works = [...works, ...dropped];
  }
  works.sort((a, b) => a.order - b.order);
  // A pathway is complete or absent: a lost required resource hides the whole
  // path. A lost optional resource only drops its own link.
  const kept = new Set(resources.map((r) => r.id));
  const pathways = (p.pathways ?? [])
    .filter((pw) => pw.steps.every((s) => s.required.every((id) => kept.has(id))))
    .map((pw) => ({ ...pw, steps: pw.steps.map((s) => ({ ...s, optional: s.optional.filter((id) => kept.has(id)) })) }))
    // A step left with no resources and no instruction would be empty: hide rather than show a hollow step.
    .filter((pw) => pw.steps.every((s) => s.required.length + s.optional.length > 0 || (s.activity ?? "").length > 0));
  return { ...p, works, resources, ...(p.pathways ? { pathways } : {}) };
}

export function parseWithdrawals(raw: unknown): Set<string> {
  const list = (raw as { withdrawn?: unknown })?.withdrawn;
  if (!Array.isArray(list)) throw new Error("withdrawals file must be {\"withdrawn\": [ids]}");
  for (const id of list) {
    if (typeof id !== "string" || !/^[A-Za-z0-9-]{1,40}$/.test(id)) throw new Error("withdrawals file: invalid id");
  }
  return new Set(list as string[]);
}
