// A6 coverage report: published, pending, derived-capable and missing, kept apart. Read-only, offline.
//   node scripts/library-coverage-report.mjs [--pending fragment.json ...] [--omit R6838,R6839] [--json]
//
// Per work with a verified structure (Phase 1: the five Chumashim), for each unit (a chapter, a verse):
//   approved stored  a stored catalogue resource whose scope is exactly that unit (any provider). "Sefaria primary text" is the
//                   subset that would make a Direct link redundant (text_reference / text_selection, Sefaria)
//   released        the subset of approved stored resources named in the catalogue's release manifest bindings, i.e. authorized for
//                   public release. This is the manifest, not a deployment: whether a deployment is live is never inferred here
//   pending         the same as approved stored, but only in a --pending batch fragment that is not in the catalogue yet (e.g. B34);
//                   --omit drops named ids from the fragment (e.g. proposed duplicates)
//   derived-capable inside the verified structure, so a Direct link can be built on request; never counted as published
//   missing         inside the structure, but neither published nor pending nor derived-capable (0 whenever the work has a
//                   structure and a visible Sefaria landing)
// Direct links are never added to resource counts.
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const rl = loadLib("referencelinks");
const read = (u) => JSON.parse(readFileSync(u, "utf8"));
const S = read(new URL("../src/content/library/structures.json", import.meta.url));
const cat = read(new URL("../src/content/library/catalogue.json", import.meta.url));
const args = process.argv.slice(2);
const pendingFiles = args.flatMap((a, i) => (args[i - 1] === "--pending" ? [a] : []));
const pending = pendingFiles.flatMap((f) => {
  const j = read(f);
  return Array.isArray(j) ? j : (j.resources ?? []);
});
const known = new Set(cat.resources.map((r) => r.id));
const omit = new Set((args[args.indexOf("--omit") + 1] ?? "").split(",").filter((x) => /^[A-Za-z0-9-]+$/.test(x) && args.includes("--omit")));
const pendingNew = pending.filter((r) => !known.has(r.id) && !omit.has(r.id));
const bound = new Set(Object.keys(cat.release?.bindings ?? {}));

const PRIMARY = new Set(["text_reference", "text_selection"]);
function exactUnits(resources, workId, chapters) {
  // Which chapters / verses does a resource cover exactly? A chapter resource covers chapter c (scope [c] or [c,1]..[c,last]).
  const chapter = new Map(), verse = new Map();
  const add = (m, k, r) => m.set(k, [...(m.get(k) ?? []), r]);
  for (const r of resources) for (const a of r.associations) {
    if (a.workId !== workId || !a.scope || a.scope.scheme !== "numeric" || a.commentary) continue;
    const { from, to } = a.scope;
    const c = from[0];
    if (from.length === 1 && to.length === 1 && to[0] === c) add(chapter, c, r);
    else if (from.length === 2 && to.length === 2 && to[0] === c) {
      if (from[1] === 1 && to[1] === chapters[c - 1]) add(chapter, c, r);
      if (from[1] === to[1]) add(verse, `${c}:${from[1]}`, r);
    }
  }
  return { chapter, verse };
}
const sefariaPrimary = (rs) => rs.some((r) => r.provider === "Sefaria" && r.format === "text" && r.associations.some((a) => PRIMARY.has(a.relationship)));

// Cross-check: every pending chapter resource must span exactly the verified verse count of its chapter.
const structureMismatches = pendingNew.flatMap((r) => r.associations.flatMap((a) => {
  const e = S.works[a.workId];
  if (!e || !a.scope || a.scope.scheme !== "numeric" || a.scope.from.length !== 2) return [];
  const [c] = a.scope.from;
  return a.scope.from[1] === 1 && a.scope.to[0] === c && a.scope.to[1] === e.chapters[c - 1] ? [] : [r.id];
}));
const rows = [];
for (const [id, e] of Object.entries(S.works)) {
  const w = cat.works.find((x) => x.id === id);
  const pub = exactUnits(cat.resources, id, e.chapters);
  const pen = exactUnits(pendingNew, id, e.chapters);
  const landing = rl.sefariaLandingSlug(cat.resources, id) === e.slug;
  const chapters = e.chapters.length, verses = e.chapters.reduce((a, b) => a + b, 0);
  const row = { work: id, title: w.title, chapters, verses, parshiyos: cat.resources.filter((r) => /^R61\d\d$/.test(r.id) && r.associations.some((a) => a.workId === id)).length };
  for (const [unit, total, p, q] of [["chapter", chapters, pub.chapter, pen.chapter], ["verse", verses, pub.verse, pen.verse]]) {
    const published = p.size, released = [...p.values()].filter((rs) => rs.some((r) => bound.has(r.id))).length, publishedSefaria = [...p.values()].filter(sefariaPrimary).length;
    const pendingOnly = [...q.keys()].filter((k) => !(p.has(k) && sefariaPrimary(p.get(k)))).length;
    const derivedCapable = landing ? total - publishedSefaria - [...q.entries()].filter(([k, v]) => !(p.has(k) && sefariaPrimary(p.get(k))) && sefariaPrimary(v)).length : 0;
    const covered = new Set([...p.keys(), ...q.keys()]);
    row[unit] = { total, approvedStored: published, released, publishedSefariaPrimary: publishedSefaria, pending: pendingOnly, derivedCapable, missing: landing ? 0 : total - covered.size };
  }
  rows.push(row);
}
const sum = (u, k) => rows.reduce((n, r) => n + r[u][k], 0);
const KEYS = ["total", "approvedStored", "released", "publishedSefariaPrimary", "pending", "derivedCapable", "missing"];
const out = { generated: new Date().toISOString().slice(0, 10), pendingBatches: pendingFiles, pendingResourcesNotInCatalogue: pendingNew.length, pendingScopesDisagreeingWithStructure: structureMismatches.length, catalogue: { works: cat.works.length, resources: cat.resources.length }, parshiyot: rows.reduce((n, r) => n + r.parshiyos, 0), rows, release: { manifestId: cat.release?.manifestId ?? null, authorizedOn: cat.release?.authorizedOn ?? null, boundResources: bound.size, note: "authorized for release per the manifest; deployment status is not inferred" }, omitted: [...omit], totals: { chapter: Object.fromEntries(KEYS.map((k) => [k, sum("chapter", k)])), verse: Object.fromEntries(KEYS.map((k) => [k, sum("verse", k)])) } };
if (args.includes("--json")) console.log(JSON.stringify(out, null, 1));
else {
  const pad = (v, n) => String(v).padStart(n);
  console.log(`Coverage (Phase 1, five Chumashim). Catalogue ${out.catalogue.resources} resources / ${out.catalogue.works} works; pending resources not yet in the catalogue: ${out.pendingResourcesNotInCatalogue} (scopes disagreeing with the verified structure: ${out.pendingScopesDisagreeingWithStructure}); Parsha primary-text links: ${out.parshiyot}/54\nRelease manifest ${out.release.manifestId} (${out.release.authorizedOn}): ${out.release.boundResources} resources authorized; deployment status is not inferred. Omitted pending ids: ${out.omitted.join(",") || "none"}`);
  for (const u of ["chapter", "verse"]) {
    console.log(`\n${u.toUpperCase()}S       total approved released sefaria-text pending derived missing`);
    for (const r of rows) console.log(`${r.title.padEnd(10)} ${KEYS.map((k) => pad(r[u][k], k === "total" ? 5 : 9)).join(" ")}`);
    const t = out.totals[u];
    console.log(`${"TOTAL".padEnd(10)} ${KEYS.map((k) => pad(t[k], k === "total" ? 5 : 9)).join(" ")}`);
  }
}
