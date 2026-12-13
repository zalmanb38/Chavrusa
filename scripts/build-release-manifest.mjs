// Release-candidate manifest for OWNER REVIEW. Reads the git-ignored private projection and writes a summary, a proposed
// catalogue listing and a gate checklist OUTSIDE the repository. It changes nothing, publishes nothing and never enables
// public access (LIBRARY_PUBLIC_RELEASED stays false in src/lib/library/release.ts).
//   node scripts/build-release-manifest.mjs <register.json> <output-dir>
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";

const [registerPath, outDir] = process.argv.slice(2);
const priv = "src/content/library/private/projection.json";
if (!registerPath || !outDir) { console.error("Usage: node scripts/build-release-manifest.mjs <register.json> <output-dir>"); process.exit(2); }
if (!existsSync(priv)) { console.error("No private projection here."); process.exit(2); }
const raw = readFileSync(priv), p = JSON.parse(raw), reg = JSON.parse(readFileSync(registerPath, "utf8"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const tally = (xs, f) => { const o = {}; for (const x of xs) { const k = f(x) ?? "none"; o[k] = (o[k] ?? 0) + 1; } return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };
const release = readFileSync("src/lib/library/release.ts", "utf8");
const workById = new Map(p.works.map((w) => [w.id, w]));
const ids = new Set(p.resources.map((r) => r.id)), approvedIds = new Set(reg.approved_listings.map((l) => l.listing_id));
const regById = new Map(reg.approved_listings.map((l) => [l.listing_id, l]));
// Exact binding: one digest per approved destination over everything the library publishes about it (not counts).
const canon = (r) => JSON.stringify({id: r.id, url: r.url, title: r.title, provider: r.provider, format: r.format, language: r.language, languages: r.languages ?? null, associations: r.associations});
const destinations = p.resources.slice().sort((a, b) => a.id.localeCompare(b.id)).map((r) => ({id: r.id, url: r.url, registerUrlMatches: regById.get(r.id)?.destination_url === r.url, associationCount: r.associations.length, sha256: sha(canon(r))}));
const setHash = sha(destinations.map((d) => d.id + " " + d.sha256).join("\n"));
const notInRegister = approvedIds.size ? p.resources.filter((r) => !approvedIds.has(r.id)).map((r) => r.id) : null;
const m = {
  schema: "chavrusa-library-release-manifest-1", generatedFor: "owner review", publicAccessEnabled: /LIBRARY_PUBLIC_RELEASED\s*=\s*true/.test(release),
  projectionSha256: sha(raw), registerSha256: sha(readFileSync(registerPath)), registerRevision: reg.revision, registerPublicationApproved: reg.publication_approved,
  destinationSet: {count: destinations.length, sha256: setHash, allUrlsMatchRegister: destinations.every((d) => d.registerUrlMatches), standaloneResources: p.resources.filter((r) => r.associations.length === 0).length, withAssociations: p.resources.filter((r) => r.associations.length > 0).length},
  homeShelf: p.shelf ?? [],
  counts: {works: p.works.length, resources: p.resources.length, associations: p.resources.reduce((n, r) => n + r.associations.length, 0)},
  worksByCategory: tally(p.works, (w) => w.category), resourcesByProvider: tally(p.resources, (r) => r.provider), resourcesByFormat: tally(p.resources, (r) => r.format),
  associationsByRelationship: tally(p.resources.flatMap((r) => r.associations), (a) => a.relationship),
  scoped: {structuredScope: p.resources.filter((r) => r.associations.some((a) => a.scope)).length, commentaryLinks: p.resources.filter((r) => r.associations.some((a) => a.commentary)).length},
  language: {resourcesWithVerifiedLanguageSet: p.resources.filter((r) => r.languages?.length).length, resourcesShownAsLanguageNotStated: p.resources.filter((r) => !r.languages?.length && !r.language).length},
  bavli: {worksWithVerifiedBounds: p.works.filter((w) => w.bounds).length, bavliWorks: p.works.filter((w) => w.scheme === "bavli").length},
  parentChildWorks: p.works.filter((w) => w.parentWorkId).length,
  heldInRegister: reg.remaining_held_resources?.length ?? null, resolvedHeldInRegister: reg.resolved_held_resources?.length ?? null,
  registerEntriesNotInProjection: approvedIds.size ? [...approvedIds].filter((i) => !ids.has(i)).length : null, projectionEntriesNotInRegister: notInRegister?.length ?? null,
};
mkdirSync(outDir, {recursive: true});
writeFileSync(join(outDir, "release-manifest.json"), JSON.stringify({...m, destinations}, null, 2));
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
const rows = ["resource_id,title,provider,format,url,classification,work_id,work_title,relationship,reference,languages"];
for (const r of p.resources) {
  const langs = (r.languages ?? (r.language ? [r.language] : [])).join("|");
  if (!r.associations.length) rows.push([r.id, r.title, r.provider, r.format, r.url, "standalone discovery resource (no work association)", "", "", "standalone", "", langs].map(q).join(","));
  for (const a of r.associations) rows.push([r.id, r.title, r.provider, r.format, r.url, "work-associated", a.workId, workById.get(a.workId)?.title, a.relationship, a.referenceLabel, langs].map(q).join(","));
}
writeFileSync(join(outDir, "proposed-initial-catalogue.csv"), "\uFEFF" + rows.join("\n") + "\n");
console.log(JSON.stringify({publicAccessEnabled: m.publicAccessEnabled, ...m.counts, destinationSet: m.destinationSet, registerNotInProjection: m.registerEntriesNotInProjection, projectionNotInRegister: m.projectionEntriesNotInRegister, languageSet: m.language.resourcesWithVerifiedLanguageSet}));
