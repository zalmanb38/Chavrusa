// usage: node scripts/apply-language-batch.mjs BATCH.json [BATCH2.json ...]
// Writes verified language/languages from reviewed batch files into catalogue.json and recomputes the
// release binding of exactly the resources whose language changed. FOR THE RELEASE OWNER: re-binding is
// the release authorization, so only run this on batches you have approved. Nothing else is touched.
import { readFileSync, writeFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";
const val = loadLib("validate");
const p = new URL("../src/content/library/catalogue.json", import.meta.url);
const raw = readFileSync(p, "utf8");
const C = JSON.parse(raw);
const byId = new Map(C.resources.map((r) => [r.id, r]));
let n = 0;
for (const f of process.argv.slice(2)) {
  for (const e of JSON.parse(readFileSync(f, "utf8")).entries) {
    if (e.holdReason) throw new Error(`${e.resourceId}: on hold, not appliable`);
    const r = byId.get(e.resourceId);
    if (!r || r.url !== e.url) throw new Error(`${e.resourceId}: url mismatch`);
    if (r.language !== null || r.languages !== undefined) throw new Error(`${e.resourceId}: already has language data`);
    r.language = e.language;
    if (e.languages) r.languages = e.languages;
    C.release.bindings[r.id] = val.bindingOf(r);
    n++;
  }
}
writeFileSync(p, JSON.stringify(C) + (raw.endsWith("\n") ? "\n" : ""));
console.log(`applied ${n} resources`);
