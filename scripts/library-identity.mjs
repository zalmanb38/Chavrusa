// Permanent identity of Library works and resources, shared by the ledger refresh script and the tests.
//
// A member's saved item is only a key such as "work:W0001", "resource:R0084" or "ref:W0001@2a". The key must keep meaning
// the same thing for as long as it exists, across every catalogue release. The fingerprint is what "the same thing" means:
//   work:     its title, its bookmark scheme, its reference bounds, its sections, its subunits and its parent Sefer (every
//             one of them decides which places exist and what a saved place means);
//   resource: its provider, title and address (URL), and for every Sefer it is associated with, the Sefer, the scope
//             (which part of it), the edition and the commentary it covers.
// Everything else (descriptions, ordering, categories, language, relationship names, reference labels, extra records) can
// change freely, and the catalogue can grow without limit. A genuine correction to a fingerprinted field (a dead link
// replaced, a title typo) is recorded in scripts/fixtures/library-id-amendments.json so it is a visible, reviewed decision
// and never an accident.
//
// FP_VERSION is the version of THIS definition. The ledger records the version it was written with; a different version
// needs a deliberate, checked rebaseline (scripts/refresh-library-id-ledger.mjs --rebaseline), never a silent rewrite.
import { createHash } from "node:crypto";

export const FP_VERSION = 5;

const hash = (parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

/** Deterministic form of any JSON value: object keys sorted, arrays keep their order, undefined becomes null. */
export function canonical(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return v.map(canonical);
  if (typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
  return v;
}

/** One association, reduced to the parts that decide what the resource is about. */
const associationIdentity = (a) => canonical({ workId: a.workId, scope: a.scope ?? null, edition: a.edition ?? null, commentary: a.commentary ?? null });

export const workFingerprint = (w) =>
  hash(["work", w.title, w.scheme ?? null, canonical(w.bounds), canonical(w.sections), canonical(w.subunits), w.parentWorkId ?? null]);

export const resourceFingerprint = (r) => {
  const seen = new Map();
  for (const a of r.associations ?? []) {
    const id = associationIdentity(a);
    seen.set(JSON.stringify(id), id);
  }
  const assocs = [...seen.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([, v]) => v);
  return hash(["resource", r.provider, r.title, r.url, assocs]);
};

// The version-4 definitions, kept only so a rebaseline can prove nothing changed under the OLD rules first.
export const legacy = {
  4: {
    work: (w) => hash(["work", w.title, w.scheme ?? null]),
    resource: (r) => hash(["resource", r.provider, r.title, r.url, [...new Set((r.associations ?? []).map((a) => a.workId))].sort()]),
  },
};

export const workLabel = (w) => w.title;
export const resourceLabel = (r) => `${r.provider}: ${r.title}`;
