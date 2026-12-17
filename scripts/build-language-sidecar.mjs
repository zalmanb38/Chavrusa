// Rebuilds src/content/library/languages.json from the reviewable batches and prints each batch's digest.
// It approves nothing: to publish a batch, the release owner adds {batch, digest, approvedBy, approvedOn} to
// language-approvals.json. Any later edit to the batch changes its digest and hides it again.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const { batchDigest } = loadLib("languagedata");
const dir = new URL("../docs/library-language-batches/", import.meta.url);
const batches = {};
for (const f of readdirSync(dir).filter((x) => /^LANG-.*\.json$/.test(x) && x !== "LANG-HOLD.json").sort()) {
  const b = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  batches[b.batch] = Object.fromEntries(b.entries.map((e) => {
    const codes = e.languages ?? [e.language];
    const partial = Object.keys(e.partial ?? {}).filter((c) => !codes.includes(c)).sort();
    return [e.resourceId, partial.length ? [e.url, codes, partial] : [e.url, codes]];
  }).sort((a, c) => a[0].localeCompare(c[0])));
}
const out = {
  schema: "chavrusa-library-languages-2",
  _note: "Reviewable language batches (docs/library-language-batches). Nothing here shows until language-approvals.json names the batch and its digest.",
  batches,
};
writeFileSync(new URL("../src/content/library/languages.json", import.meta.url), JSON.stringify(out) + "\n");
for (const [name, records] of Object.entries(batches)) console.log(name, Object.keys(records).length, batchDigest(records));
