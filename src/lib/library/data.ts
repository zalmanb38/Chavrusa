// Server-side loading of the library projection, behind the release switch.
//
// off      nothing is read; callers treat the library as not existing
// private  the real local projection if it has been generated, else the
//          synthetic fixture. Never available in a production build.
// public   (after a separate release approval) the committed approved
//          projection, src/content/library/catalogue.json.
//
// The real catalogue is read from disk at request time and is never imported,
// so it cannot be bundled into a build by accident.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import synthetic from "@/content/library/synthetic.json";
import withdrawalsFile from "@/content/library/withdrawals.json";
import rolesFile from "@/content/library/roles.json";
import languagesFile from "@/content/library/languages.json";
import languageApprovals from "@/content/library/language-approvals.json";
import { LIVE } from "./livestructures";
import { applyAramaic, applyLanguages } from "./languagedata";
import aramaicFile from "@/content/library/aramaic-targumim.json";
import { applyHebrewTitles } from "./hebrewtitles";
import hebrewTitlesFile from "@/content/library/hebrew-titles.json";
import { applySections } from "./sectiondata";
import sectionScopesFile from "@/content/library/section-scopes.json";
import { applyRoles, usableRoles } from "./roles";
import { libraryMode, type LibraryMode } from "./release";
import { buildIndex, type Index } from "./search";
import draftCopy from "@/content/library/draft-copy.json";
import { findWorkBySegment, workSlug } from "./view";
import type { Projection, Resource } from "./types";
import { validateProjection } from "./validate";
import { applyWithdrawals, parseWithdrawals } from "./withdraw";

export interface LoadedLibrary {
  mode: Exclude<LibraryMode, "off">;
  source: "synthetic" | "private" | "catalogue";
  projection: Projection;
  /** Resources individually withdrawn (removed from `projection`): kept only so a derived link can never rebuild their destination. */
  withdrawn: Resource[];
  index: Index;
}

/** Subject names in every locale, so a Hebrew, French or Spanish word for a subject ("רמב״ם") finds its works as well. */
const CATEGORY_NAMES: Record<string, string[]> = (() => {
  const out: Record<string, string[]> = {};
  for (const d of Object.values(draftCopy as unknown as Record<string, { Library?: { cat?: Record<string, string> } }>)) {
    for (const [k, v] of Object.entries(d.Library?.cat ?? {})) (out[k] ??= []).push(...v.split("—").map((x) => x.trim()));
  }
  return out;
})();

let cached: LoadedLibrary | null = null;

function readJson(file: string): Projection {
  return JSON.parse(readFileSync(file, "utf8")) as Projection;
}

/** The loaded library, or null when the library is switched off. */
export function loadLibrary(): LoadedLibrary | null {
  const mode = libraryMode();
  if (mode === "off") return null;
  if (cached && cached.mode === mode) return cached;

  const root = process.cwd();
  const publicFile = path.join(root, "src/content/library/catalogue.json");
  const privateFile = path.join(root, "src/content/library/private/projection.json");

  let source: LoadedLibrary["source"];
  let projection: Projection;
  if (mode === "public" && existsSync(publicFile)) {
    source = "catalogue";
    projection = readJson(publicFile);
  } else if (mode === "private" && existsSync(privateFile)) {
    source = "private";
    projection = readJson(privateFile);
  } else if (mode === "public") {
    // Public never falls back to anything: no committed, authorized
    // projection means an empty library, not sample or private data.
    source = "catalogue";
    projection = { schema: "chavrusa-library-projection-1", works: [], resources: [] };
  } else {
    source = "synthetic";
    projection = synthetic as unknown as Projection;
  }

  // Withdrawals come off first, so no later stage can see them. The list is
  // committed (IDs only) and read in every mode.
  const withdrawn = parseWithdrawals(withdrawalsFile);
  const withdrawnResources = projection.resources.filter((r) => withdrawn.has(r.id));
  const fullProjection = projection;
  projection = applyWithdrawals(projection, withdrawn);

  // Fail closed: a projection that does not validate is never served.
  const errors = validateProjection(projection, {
    withdrawnIds: withdrawn,
    // Any public content (works or resources) needs a valid release manifest; only a truly empty library passes without one.
    requireRelease: mode === "public" && (projection.resources.length > 0 || projection.works.length > 0),
  });
  if (errors.length > 0) {
    throw new Error(`Torah Library projection refused: ${errors.slice(0, 3).join("; ")}`);
  }
  // Roles (TL-UX-10) are a sidecar keyed by resource and work. They are checked against the validated projection, fail closed, and
  // merged in memory afterwards, so they can never alter a destination, a mapping, a binding or a count.
  if (source === "catalogue") {
    // Judged against the projection BEFORE individual withdrawals, and never fatal: withdrawing one resource, or a faulty sidecar,
    // can never take the Library down (a bad key is dropped and reported; the release tests refuse a shipped table with any problem).
    const { roles, problems } = usableRoles(fullProjection, withdrawn, rolesFile);
    if (problems.length > 0) console.warn(`Torah Library roles: ${problems.length} entries ignored: ${problems.slice(0, 3).join("; ")}`);
    projection = applyRoles(projection, { roles });
    // Learning languages, the same way, and only from batches the release owner has explicitly approved.
    projection = applyAramaic(applyLanguages(projection, languagesFile, languageApprovals), aramaicFile);
    // A Sefer with a verified chapter structure gets the reference boxes, without touching the catalogue.
    const structured: Record<string, unknown> = { ...LIVE.chabad.works, ...LIVE.structures.works };
    projection = { ...projection, works: projection.works.map((w) => (!w.scheme && Object.hasOwn(structured, w.id) ? { ...w, scheme: "numeric" as const } : w)) };
    projection = applySections(projection, LIVE.structures, sectionScopesFile, LIVE.chabad);
    projection = applyHebrewTitles(projection, hebrewTitlesFile);
  }
  cached = { mode, source, projection, withdrawn: withdrawnResources, index: buildIndex(projection.works, projection.resources, CATEGORY_NAMES) };
  return cached;
}

export { workSlug };

/** Resolve a URL segment to a work by its ID prefix. */
export function findWork(lib: LoadedLibrary, segment: string) {
  return findWorkBySegment(lib.projection.works, segment);
}
