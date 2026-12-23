// Merges batch fragments into catalogue.json (compact, as the repo stores it).
// usage: node scripts/apply-library-batch.mjs CATALOGUE.json FRAGMENT.json [FRAGMENT.json ...]
// Refuses (exit 1): a duplicate work or resource id, an unknown work in an association, and a second resource at
// an address the validator treats as the same (canonicalUrl in src/lib/library/validate.ts: the one duplicate rule).
// Release bindings are never touched here.
import { readFileSync, writeFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const { canonicalUrl } = loadLib("validate");
const [catPath, ...fragPaths] = process.argv.slice(2);
if (!catPath || fragPaths.length === 0) { console.error("usage: apply-library-batch.mjs CATALOGUE.json FRAGMENT.json [...]"); process.exit(2); }
const fail = (m) => { console.error(m); process.exit(1); };
const cat = JSON.parse(readFileSync(catPath, "utf8"));
const owner = new Map(cat.resources.map((r) => [canonicalUrl(r.url), r.id]));
const rids = new Set(cat.resources.map((r) => r.id));
const wids = new Set(cat.works.map((w) => w.id));
for (const p of fragPaths) {
  const f = JSON.parse(readFileSync(p, "utf8"));
  for (const w of f.works ?? []) { if (wids.has(w.id)) fail(`duplicate work ${w.id}`); wids.add(w.id); }
  for (const r of f.resources ?? []) {
    if (rids.has(r.id)) fail(`duplicate resource ${r.id}`);
    const twin = owner.get(canonicalUrl(r.url));
    if (twin) fail(`${r.id}: same address as ${twin} (${r.url})`);
    for (const a of r.associations) if (!wids.has(a.workId)) fail(`${r.id}: unknown work ${a.workId}`);
    rids.add(r.id); owner.set(canonicalUrl(r.url), r.id);
  }
  cat.works.push(...(f.works ?? [])); cat.resources.push(...(f.resources ?? []));
}
writeFileSync(catPath, JSON.stringify(cat));
console.log("ok", cat.works.length, "works", cat.resources.length, "resources");
