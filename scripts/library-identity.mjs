// Permanent identity of Library works and resources, shared by the ledger refresh script and the tests.
//
// A member's saved item is only a key such as "work:W0001" or "resource:R0084". The key must keep meaning the same thing
// for as long as it exists, across every catalogue release. The fingerprint is what "the same thing" means:
//   work:     its title and its bookmark scheme (a changed scheme would change what a saved place means);
//   resource: its provider, title, address (URL) and the Sefarim it is associated with.
// Everything else (descriptions, ordering, categories, language, extra records) can change freely, and the catalogue
// can grow without limit. A genuine correction to a fingerprinted field (a dead link replaced, a title typo) is recorded
// in scripts/fixtures/library-id-amendments.json so it is a visible, reviewed decision and never an accident.
import { createHash } from "node:crypto";

const hash = (parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

export const workFingerprint = (w) => hash(["work", w.title, w.scheme ?? null]);
export const resourceFingerprint = (r) =>
  hash(["resource", r.provider, r.title, r.url, [...new Set((r.associations ?? []).map((a) => a.workId))].sort()]);

export const workLabel = (w) => w.title;
export const resourceLabel = (r) => `${r.provider}: ${r.title}`;
