// Marks (with 0) the Simanim in structures.json that have no text at the provider (Sefaria), so neither
// the number pickers nor a derived link can open an empty page. Only separately numbered parts may hold 0. Run: node scripts/audit-structure-gaps.mjs
import { readFileSync, writeFileSync } from "node:fs";

const { works } = JSON.parse(readFileSync("src/content/library/structures.json", "utf8"));

const jobs = [];
for (const [id, work] of Object.entries(works)) {
  if (work.kind === "amud") continue;
  if (Array.isArray(work.chapters)) jobs.push({ id, section: "", slug: work.slug, count: work.chapters.length });
  for (const [section, s] of Object.entries(work.sections ?? {})) {
    if (Array.isArray(s.chapters) && s.levels !== 1) jobs.push({ id, section, slug: s.slug, count: s.chapters.length });
  }
}

const gaps = {};
const unchecked = [];
let next = 0;
// Sefaria rate-limits bursts, so a refused request waits and tries again.
async function shapeOf(slug) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://www.sefaria.org/api/shape/${encodeURIComponent(slug)}`);
    if (res.ok) return res.json();
    if (attempt === 5) throw new Error(String(res.status));
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
}

async function worker() {
  while (next < jobs.length) {
    const job = jobs[next++];
    try {
      const body = await shapeOf(job.slug);
      const shape = (Array.isArray(body) ? body[0] : body)?.chapters;
      // Only a shape that lines up slot for slot with ours says anything about a given number.
      if (!Array.isArray(shape) || shape.length !== job.count) { unchecked.push(job); continue; }
      const has = (n) => (Array.isArray(n) ? n.some(has) : n > 0);
      const missing = shape.flatMap((n, i) => (has(n) ? [] : [i + 1]));
      if (missing.length) ((gaps[job.id] ??= {})[job.section] = missing);
    } catch {
      unchecked.push(job);
    }
  }
}
await Promise.all(Array.from({ length: 2 }, worker));

const file = "src/content/library/structures.json";
const table = JSON.parse(readFileSync(file, "utf8"));
for (const [id, parts] of Object.entries(gaps).sort(([a], [b]) => a.localeCompare(b))) {
  for (const [section, missing] of Object.entries(parts)) {
    console.log(id, section || "-", `${missing.length} missing`);
    if (section) for (const n of missing) table.works[id].sections[section].chapters[n - 1] = 0;
  }
}
writeFileSync(file, JSON.stringify(table) + "\n");
console.log(`checked ${jobs.length - unchecked.length}/${jobs.length}; unchecked:`, unchecked.map((j) => j.slug).join(" | ") || "none");
